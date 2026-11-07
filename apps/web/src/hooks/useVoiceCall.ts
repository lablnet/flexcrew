import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';
import { functionResultMessages, noticeMessages, parseFunctionCall, taskFrom } from '../lib/voiceTasks.js';

export type CallEngine = 'openai-realtime' | 'cascade';
export type CallPhase = 'idle' | 'connecting' | 'live' | 'error';

export interface CallTranscriptLine {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface UseVoiceCallOptions {
  /** Fallback text sender when running in Cascade mode (works with any BYOK model). */
  onCascadeSend?: (text: string) => boolean;
  /** Starts a task in a new chat for the voice model; `finished` resolves with the result text when it is done. */
  onStartTask?: (task: string) => Promise<{ title: string; finished: Promise<string> }>;
  /** Called when a call ends, with what was said, so the chat it started in can get a summary. */
  onCallEnded?: (transcript: CallTranscriptLine[]) => void;
}

/**
 * Interactive Voice Call controller supporting:
 * - OpenAI Realtime WebRTC (low-latency two-way audio + live transcripts + type-while-speaking)
 * - Cascade fallback (works with Anthropic, Gemini, OpenAI-compatible via browser speech + chat turn)
 * - Live mic level meter, mute, camera preview, and browser screen share (`getDisplayMedia`).
 */
export function useVoiceCall(options: UseVoiceCallOptions = {}) {
  const api = useApi();
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [engine, setEngine] = useState<CallEngine>('openai-realtime');
  const [minimized, setMinimized] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<CallTranscriptLine[]>([]);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [mediaKind, setMediaKind] = useState<'camera' | 'screen' | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const transcriptRef = useRef<CallTranscriptLine[]>([]);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  transcriptRef.current = transcript;

  const appendLine = useCallback((role: 'user' | 'assistant', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscript((prev) => [...prev, { id: crypto.randomUUID(), role, text: clean }]);
  }, []);

  const stopMediaShare = useCallback(() => {
    mediaStream?.getTracks().forEach((t) => t.stop());
    setMediaStream(null);
    setMediaKind(null);
  }, [mediaStream]);

  const cleanup = useCallback(() => {
    if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    dcRef.current?.close();
    dcRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (audioElRef.current) { audioElRef.current.srcObject = null; audioElRef.current = null; }
    setLevel(0);
    setMuted(false);
  }, []);

  const endCall = useCallback(() => {
    const lines = transcriptRef.current;
    if (lines.length) optionsRef.current.onCallEnded?.(lines);
    stopMediaShare();
    cleanup();
    setPhase('idle');
    setMinimized(false);
    setError(null);
  }, [cleanup, stopMediaShare]);

  useEffect(() => () => { cleanup(); }, [cleanup]);

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        setLevel(Math.min(1, sum / (data.length * 140)));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch { /* meter is optional */ }
  }, []);

  const startCall = useCallback(async (preferredEngine: CallEngine = engine) => {
    setError(null);
    setPhase('connecting');
    setEngine(preferredEngine);
    setMinimized(false);
    setTranscript([]);

    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = mic;
      startMeter(mic);

      if (preferredEngine === 'cascade') {
        setPhase('live');
        appendLine('assistant', 'Cascade call ready. Speak or type below while on the call.');
        return;
      }

      // OpenAI Realtime WebRTC handshake using ephemeral server-minted BYOK secret
      const session = await api.createRealtimeSession({ voice: 'verse' });
      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioElRef.current = audioEl;
      pc.ontrack = (event) => { audioEl.srcObject = event.streams[0]; };

      mic.getTracks().forEach((track) => pc.addTrack(track, mic));

      const dc = pc.createDataChannel('oai-events');
      dcRef.current = dc;
      const send = (messages: string[]) => { if (dc.readyState === 'open') messages.forEach((m) => dc.send(m)); };
      const handleCall = async (call: NonNullable<ReturnType<typeof parseFunctionCall>>) => {
        const task = taskFrom(call);
        const start = optionsRef.current.onStartTask;
        if (!task || !start) { send(functionResultMessages(call.callId, 'This call cannot start tasks.')); return; }
        try {
          const started = await start(task);
          appendLine('assistant', `Started a task in a new chat: ${started.title}`);
          send(functionResultMessages(call.callId, `Started in a new chat called "${started.title}". It runs in the background; you will be told when it finishes.`));
          void started.finished.then((result) => send(noticeMessages(`The task "${started.title}" finished. Result: ${result}`)))
            .catch((e) => send(noticeMessages(`The task "${started.title}" failed: ${errorMessage(e)}`)));
        } catch (e) {
          send(functionResultMessages(call.callId, `Could not start the task: ${errorMessage(e)}`));
        }
      };
      dc.onmessage = (event) => {
        try {
          const raw = JSON.parse(String(event.data)) as unknown;
          const call = parseFunctionCall(raw);
          if (call) { void handleCall(call); return; }
          const msg = raw as { type?: string; transcript?: string };
          if (msg.type === 'conversation.item.input_audio_transcription.completed' && msg.transcript) {
            appendLine('user', msg.transcript);
          } else if (msg.type === 'response.audio_transcript.done' && msg.transcript) {
            appendLine('assistant', msg.transcript);
          }
        } catch { /* ignore non-json events */ }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpResponse = await fetch(`https://api.openai.com/v1/realtime?model=${encodeURIComponent(session.model)}`, {
        method: 'POST',
        body: offer.sdp,
        headers: {
          Authorization: `Bearer ${session.clientSecret}`,
          'Content-Type': 'application/sdp',
        },
      });
      if (!sdpResponse.ok) throw new Error(`Realtime WebRTC handshake failed (${sdpResponse.status})`);
      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
      setPhase('live');
    } catch (e) {
      cleanup();
      setError(errorMessage(e));
      setPhase('error');
    }
  }, [api, appendLine, cleanup, engine, startMeter]);

  const toggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    micStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
  }, [muted]);

  /** Type while speaking: injects text into OpenAI Realtime data channel or Cascade chat. */
  const sendTypedMessage = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    appendLine('user', clean);
    if (engine === 'openai-realtime' && dcRef.current?.readyState === 'open') {
      dcRef.current.send(JSON.stringify({
        type: 'conversation.item.create',
        item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: clean }] },
      }));
      dcRef.current.send(JSON.stringify({ type: 'response.create' }));
    } else if (options.onCascadeSend) {
      options.onCascadeSend(clean);
    }
  }, [appendLine, engine, options]);

  const toggleCamera = useCallback(async () => {
    if (mediaKind === 'camera') { stopMediaShare(); return; }
    stopMediaShare();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      setMediaStream(stream);
      setMediaKind('camera');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [mediaKind, stopMediaShare]);

  const toggleScreenShare = useCallback(async () => {
    if (mediaKind === 'screen') { stopMediaShare(); return; }
    stopMediaShare();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      stream.getVideoTracks()[0].onended = () => { setMediaStream(null); setMediaKind(null); };
      setMediaStream(stream);
      setMediaKind('screen');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [mediaKind, stopMediaShare]);

  return {
    phase,
    engine,
    setEngine,
    minimized,
    setMinimized,
    muted,
    level,
    error,
    transcript,
    mediaStream,
    mediaKind,
    startCall,
    endCall,
    toggleMute,
    sendTypedMessage,
    toggleCamera,
    toggleScreenShare,
  };
}
