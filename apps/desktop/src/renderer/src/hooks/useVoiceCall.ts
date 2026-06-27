import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  INITIAL_CALL_STATE,
  StreamingSentenceChunker,
  reduceCallState,
  type VoiceCallResolution,
  type VoiceTranscriptEntry,
} from '@flexcrew/core/services/voice/index.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import {
  VoicePlaybackQueue,
  computeRmsLevel,
  concatInt16,
  downsampleTo16k,
  encodeWavBase64,
  int16ToBase64,
} from '../lib/voice/pcmAudio.js';
import {
  startAudioCapture,
  startRemoteAudioMeter,
  type AudioCaptureHandle,
} from '../lib/voice/audioCaptureWorklet.js';
import { AdaptiveVad } from '../lib/voice/vadDetector.js';
import { useCallMedia } from './useCallMedia.js';

export interface UseVoiceCallOptions {
  sessionName: string;
  activeModel: string;
  agentProcessing: boolean;
  pendingApproval: PendingApproval | null;
  preferredInputDeviceId?: string;
  preferredCameraDeviceId?: string;
  onSendMessage: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  onOpenSettings: () => void;
}

function makeTranscriptId(): string {
  return `vt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Headless Interactive Call Mode controller supporting:
 * 1. OpenAI Realtime (WebRTC with host-minted ephemeral secret + real remote AnalyserNode meter)
 * 2. Google Gemini Live (main-process BidiGenerateContent WebSocket via IPC + AudioWorklet PCM)
 * 3. Universal Cascade Mode (AudioWorklet VAD -> STT -> FlexCrew Voice Turn -> Streaming TTS)
 *
 * Strictly preserves the user's selected chat model, supports live Screen Share & Camera + Snap & Ask,
 * bridges tool calls through FlexCrew's real approval-checked agent, and syncs live state to Desktop Crew.
 */
export function useVoiceCall({
  sessionName,
  activeModel,
  agentProcessing,
  pendingApproval,
  preferredInputDeviceId,
  preferredCameraDeviceId,
  onSendMessage,
  onInterrupt,
  onOpenSettings,
}: UseVoiceCallOptions) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [resolution, setResolution] = useState<VoiceCallResolution | null>(null);
  const [transcript, setTranscript] = useState<VoiceTranscriptEntry[]>([]);
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [callState, dispatch] = useReducer(reduceCallState, INITIAL_CALL_STATE);

  const openRef = useRef(open);
  openRef.current = open;
  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;
  const resolutionRef = useRef(resolution);
  resolutionRef.current = resolution;
  const sessionNameRef = useRef(sessionName);
  sessionNameRef.current = sessionName;

  // Engine runtime handles
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureRef = useRef<AudioCaptureHandle | null>(null);
  const remoteMeterStopRef = useRef<(() => void) | null>(null);
  const peerConnRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);
  const playbackQueueRef = useRef<VoicePlaybackQueue | null>(null);
  const geminiUnsubRef = useRef<(() => void) | null>(null);
  const cascadeStreamUnsubsRef = useRef<Array<() => void>>([]);
  const cascadeChunksRef = useRef<Int16Array[]>([]);
  const cascadeHasSpeechRef = useRef(false);
  const cascadeSpeakingTurnRef = useRef(false);
  const cascadeChunkerRef = useRef(new StreamingSentenceChunker());
  const ttsQueueRef = useRef<Promise<void>>(Promise.resolve());
  const ttsAbortVersionRef = useRef(0);
  const vadRef = useRef(new AdaptiveVad({ silenceHangoverMs: 850, maxUtteranceMs: 18_000 }));
  const pendingAssistantTextRef = useRef('');
  const pendingUserTextRef = useRef('');
  const lastPresenceSyncRef = useRef(0);

  const upsertTranscript = useCallback(
    (role: 'user' | 'assistant' | 'tool', text: string, final: boolean, appendDelta = false) => {
      const clean = text.trim();
      if (!clean && !final) return;
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && !last.final) {
          const nextText = appendDelta ? `${last.text}${text}` : clean || last.text;
          return [
            ...prev.slice(0, -1),
            { ...last, text: nextText.trim(), final, timestamp: new Date().toISOString() },
          ];
        }
        if (!clean) return prev;
        return [
          ...prev.slice(-80),
          {
            id: makeTranscriptId(),
            role,
            text: clean,
            final,
            timestamp: new Date().toISOString(),
          },
        ];
      });
    },
    []
  );

  // Send live camera/screen frame into active Native Realtime engine.
  const handleLiveFrame = useCallback((frame: { jpegBase64: string; dataUrl: string }) => {
    const res = resolutionRef.current;
    if (!res || !openRef.current) return;
    if (res.engine === 'gemini-live') {
      void window.agentApi.sendGeminiLiveFrame(frame.jpegBase64);
    } else if (res.engine === 'openai-realtime') {
      const dc = dataChannelRef.current;
      if (dc && dc.readyState === 'open') {
        dc.send(
          JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'message',
              role: 'user',
              content: [{ type: 'input_image', image_url: frame.dataUrl }],
            },
          })
        );
      }
    }
  }, []);

  const media = useCallMedia({
    onLiveFrame: handleLiveFrame,
    streamLiveFrames:
      open && (resolution?.engine === 'openai-realtime' || resolution?.engine === 'gemini-live'),
    preferredCameraId: preferredCameraDeviceId,
  });

  const mediaRef = useRef(media);
  mediaRef.current = media;

  const stopAllSpeechOutput = useCallback(() => {
    ttsAbortVersionRef.current++;
    cascadeChunkerRef.current.reset();
    playbackQueueRef.current?.flush();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    setOutputLevel(0);
  }, []);

  const enqueueCascadeSentence = useCallback((sentence: string) => {
    const clean = sentence.trim();
    if (!clean) return;
    const version = ttsAbortVersionRef.current;

    ttsQueueRef.current = ttsQueueRef.current.then(async () => {
      if (version !== ttsAbortVersionRef.current || !openRef.current) return;
      dispatch({ type: 'ASSISTANT_AUDIO_START' });
      try {
        const result = await window.agentApi.synthesizeSpeech({ text: clean });
        if (version !== ttsAbortVersionRef.current || !openRef.current) return;
        if (result.audioBase64 && playbackQueueRef.current) {
          await playbackQueueRef.current.enqueueEncoded(result.audioBase64);
          return;
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          await new Promise<void>((resolve) => {
            const utter = new SpeechSynthesisUtterance(result.text || clean);
            utter.rate = 1.04;
            utter.onstart = () => setOutputLevel(0.45);
            utter.onend = () => {
              setOutputLevel(0);
              resolve();
            };
            utter.onerror = () => {
              setOutputLevel(0);
              resolve();
            };
            window.speechSynthesis.speak(utter);
          });
        }
      } catch {
        setOutputLevel(0);
      }
    });
  }, []);

  const dispatchCascadeTurn = useCallback(
    async (text: string, attachments?: MessageAttachment[]) => {
      cascadeChunkerRef.current.reset();
      cascadeSpeakingTurnRef.current = true;
      dispatch({ type: 'THINKING' });
      if (window.agentApi?.sendVoiceCascadeTurn) {
        await window.agentApi.sendVoiceCascadeTurn({
          text,
          attachments,
          hasScreenShare: mediaRef.current.screenShareEnabled,
          hasCamera: mediaRef.current.cameraEnabled,
        });
      } else {
        onSendMessage(text, attachments);
      }
    },
    [onSendMessage]
  );

  const teardownEngines = useCallback(() => {
    stopAllSpeechOutput();
    for (const unsub of cascadeStreamUnsubsRef.current) unsub();
    cascadeStreamUnsubsRef.current = [];
    geminiUnsubRef.current?.();
    geminiUnsubRef.current = null;
    void window.agentApi.stopGeminiLive?.();

    remoteMeterStopRef.current?.();
    remoteMeterStopRef.current = null;

    if (dataChannelRef.current) {
      try { dataChannelRef.current.close(); } catch { /* ignore */ }
      dataChannelRef.current = null;
    }
    if (peerConnRef.current) {
      try { peerConnRef.current.close(); } catch { /* ignore */ }
      peerConnRef.current = null;
    }
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.srcObject = null;
      remoteAudioElRef.current = null;
    }
    captureRef.current?.dispose();
    captureRef.current = null;
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) track.stop();
      micStreamRef.current = null;
    }
    playbackQueueRef.current?.dispose();
    playbackQueueRef.current = null;
    vadRef.current.reset();
    cascadeChunksRef.current = [];
    cascadeHasSpeechRef.current = false;
    cascadeSpeakingTurnRef.current = false;
    setUserSpeaking(false);
    setInputLevel(0);
    setOutputLevel(0);
  }, [stopAllSpeechOutput]);

  const endCall = useCallback(() => {
    dispatch({ type: 'END' });
    teardownEngines();
    mediaRef.current.stopAllMedia();
    setOpen(false);
    setMinimized(false);
    setMicMuted(false);
    dispatch({ type: 'RESET' });
    void window.agentApi.updateVoicePresence?.({
      callActive: false,
      callPhase: 'idle',
      callStatusText: 'Ready',
      micMuted: false,
      cameraEnabled: false,
      screenShareEnabled: false,
      inputLevel: 0,
      outputLevel: 0,
    });
  }, [teardownEngines]);

  const startOpenAIRealtime = useCallback(
    async (res: VoiceCallResolution, micStream: MediaStream) => {
      const tokenInfo = await window.agentApi.createOpenAIRealtimeSession({
        model: res.voiceModel,
        hasScreenShare: mediaRef.current.screenShareEnabled,
        hasCamera: mediaRef.current.cameraEnabled,
      });

      const pc = new RTCPeerConnection();
      peerConnRef.current = pc;

      const remoteAudio = document.createElement('audio');
      remoteAudio.autoplay = true;
      remoteAudioElRef.current = remoteAudio;

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          remoteAudio.srcObject = stream;
          remoteMeterStopRef.current?.();
          remoteMeterStopRef.current = startRemoteAudioMeter(stream, (lvl) => {
            setOutputLevel(lvl);
          });
        }
      };

      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }

      const dc = pc.createDataChannel('oai-events');
      dataChannelRef.current = dc;

      dc.onopen = () => {
        dispatch({ type: 'CONNECTED' });
      };

      dc.onmessage = (msgEvent) => {
        let data: Record<string, any>;
        try {
          data = JSON.parse(String(msgEvent.data)) as Record<string, any>;
        } catch {
          return;
        }
        const type = String(data.type ?? '');
        if (type === 'input_audio_buffer.speech_started') {
          setUserSpeaking(true);
          dispatch({ type: 'USER_SPEECH_START' });
        } else if (type === 'input_audio_buffer.speech_stopped') {
          setUserSpeaking(false);
          dispatch({ type: 'USER_SPEECH_END', statusText: 'Thinking…' });
        } else if (type === 'conversation.item.input_audio_transcription.completed') {
          const text = String(data.transcript ?? '').trim();
          if (text) {
            upsertTranscript('user', text, true);
            void window.agentApi.saveVoiceTranscript('user', text, res.voiceModel);
          }
        } else if (type === 'response.audio_transcript.delta' || type === 'response.output_audio_transcript.delta') {
          const delta = String(data.delta ?? '');
          if (delta) {
            dispatch({ type: 'ASSISTANT_AUDIO_START' });
            upsertTranscript('assistant', delta, false, true);
          }
        } else if (type === 'response.audio_transcript.done' || type === 'response.output_audio_transcript.done') {
          const text = String(data.transcript ?? '').trim();
          if (text) {
            upsertTranscript('assistant', text, true);
            void window.agentApi.saveVoiceTranscript('assistant', text, res.voiceModel);
          }
        } else if (type === 'output_audio_buffer.stopped' || type === 'response.done') {
          dispatch({ type: 'ASSISTANT_AUDIO_END' });
        } else if (type === 'response.function_call_arguments.done') {
          const callId = String(data.call_id ?? '');
          const name = String(data.name ?? 'run_flexcrew_task');
          let task = '';
          try {
            const parsed = JSON.parse(String(data.arguments ?? '{}')) as { task?: string };
            task = parsed.task ?? '';
          } catch {
            task = String(data.arguments ?? '');
          }
          if (name === 'run_flexcrew_task' && task) {
            dispatch({ type: 'TOOL_START', label: 'Running FlexCrew workspace task…' });
            upsertTranscript('tool', `Running task: ${task}`, true);
            void window.agentApi.runVoiceAgentTask(task).then((output) => {
              dispatch({ type: 'TOOL_END' });
              if (dc.readyState === 'open') {
                dc.send(
                  JSON.stringify({
                    type: 'conversation.item.create',
                    item: { type: 'function_call_output', call_id: callId, output },
                  })
                );
                dc.send(JSON.stringify({ type: 'response.create' }));
              }
            });
          }
        } else if (type === 'error') {
          const errMsg = String(data.error?.message ?? 'OpenAI Realtime session error.');
          dispatch({ type: 'ERROR', message: errMsg });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpResponse = await fetch(tokenInfo.sdpExchangeUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenInfo.ephemeralKey}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      });
      if (!sdpResponse.ok) {
        throw new Error(`OpenAI Realtime WebRTC handshake failed (HTTP ${sdpResponse.status}).`);
      }
      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });

      // Off-main-thread mic level meter for Crew / Orb animation.
      captureRef.current = await startAudioCapture(micStream, (samples) => {
        if (micMutedRef.current) {
          setInputLevel(0);
          return;
        }
        setInputLevel(computeRmsLevel(samples));
      });
    },
    [upsertTranscript]
  );

  const startGeminiLive = useCallback(
    async (res: VoiceCallResolution, micStream: MediaStream) => {
      playbackQueueRef.current = new VoicePlaybackQueue((playing, level) => {
        setOutputLevel(playing ? level : 0);
        if (playing) dispatch({ type: 'ASSISTANT_AUDIO_START' });
        else dispatch({ type: 'ASSISTANT_AUDIO_END' });
      });

      pendingAssistantTextRef.current = '';
      pendingUserTextRef.current = '';

      geminiUnsubRef.current = window.agentApi.onGeminiLiveEvent((event) => {
        if (event.type === 'ready') {
          dispatch({ type: 'CONNECTED' });
        } else if (event.type === 'audio') {
          playbackQueueRef.current?.enqueuePcm24k(event.pcm24kBase64);
        } else if (event.type === 'interrupted') {
          playbackQueueRef.current?.flush();
          dispatch({ type: 'USER_SPEECH_START' });
        } else if (event.type === 'user-transcript') {
          pendingUserTextRef.current += event.text;
          upsertTranscript('user', pendingUserTextRef.current, false);
        } else if (event.type === 'assistant-transcript') {
          pendingAssistantTextRef.current += event.text;
          upsertTranscript('assistant', pendingAssistantTextRef.current, false);
        } else if (event.type === 'turn-complete') {
          if (pendingUserTextRef.current.trim()) {
            const u = pendingUserTextRef.current.trim();
            upsertTranscript('user', u, true);
            void window.agentApi.saveVoiceTranscript('user', u, res.voiceModel);
            pendingUserTextRef.current = '';
          }
          if (pendingAssistantTextRef.current.trim()) {
            const a = pendingAssistantTextRef.current.trim();
            upsertTranscript('assistant', a, true);
            void window.agentApi.saveVoiceTranscript('assistant', a, res.voiceModel);
            pendingAssistantTextRef.current = '';
          }
          if (!playbackQueueRef.current?.isPlaying) {
            dispatch({ type: 'ASSISTANT_AUDIO_END' });
          }
        } else if (event.type === 'tool-call') {
          const task = String(event.args?.task ?? '');
          dispatch({ type: 'TOOL_START', label: 'Running FlexCrew workspace task…' });
          upsertTranscript('tool', `Running task: ${task}`, true);
          void window.agentApi.runVoiceAgentTask(task).then((output) => {
            dispatch({ type: 'TOOL_END' });
            void window.agentApi.sendGeminiLiveToolResponse(event.callId, event.name, output);
          });
        } else if (event.type === 'error') {
          dispatch({ type: 'ERROR', message: event.message });
        } else if (event.type === 'closed' && openRef.current) {
          dispatch({ type: 'ERROR', message: 'Gemini Live session disconnected.' });
        }
      });

      await window.agentApi.startGeminiLive({
        model: res.voiceModel,
        hasScreenShare: mediaRef.current.screenShareEnabled,
        hasCamera: mediaRef.current.cameraEnabled,
      });

      dispatch({ type: 'CONNECTED' });

      captureRef.current = await startAudioCapture(micStream, (samples, sampleRate) => {
        if (micMutedRef.current) {
          setInputLevel(0);
          return;
        }
        setInputLevel(computeRmsLevel(samples));
        const pcm16 = downsampleTo16k(samples, sampleRate);
        void window.agentApi.sendGeminiLiveAudio(int16ToBase64(pcm16));
      });
    },
    [upsertTranscript]
  );

  const startCascadeCall = useCallback(
    async (res: VoiceCallResolution, micStream: MediaStream) => {
      playbackQueueRef.current = new VoicePlaybackQueue((playing, level) => {
        setOutputLevel(playing ? level : 0);
        if (playing) dispatch({ type: 'ASSISTANT_AUDIO_START' });
        else dispatch({ type: 'ASSISTANT_AUDIO_END' });
      });

      cascadeChunkerRef.current.reset();
      cascadeChunksRef.current = [];
      cascadeHasSpeechRef.current = false;
      vadRef.current.reset();

      const unsubToken = window.agentApi.onStreamToken(({ token, full }) => {
        if (!openRef.current || !cascadeSpeakingTurnRef.current) return;
        upsertTranscript('assistant', full, false);
        const sentences = cascadeChunkerRef.current.push(token);
        for (const s of sentences) enqueueCascadeSentence(s);
      });

      const unsubTool = window.agentApi.onToolStart(({ action, target }) => {
        if (!openRef.current) return;
        const label = target ? `${action} ${target}` : action;
        dispatch({ type: 'TOOL_START', label });
        upsertTranscript('tool', label, true);
      });

      const unsubAppend = window.agentApi.onAppendMessage((msg) => {
        if (!openRef.current || !cascadeSpeakingTurnRef.current) return;
        if (msg.role === 'assistant' && msg.content.trim()) {
          upsertTranscript('assistant', msg.content, true);
        }
      });

      const unsubTurnEnd = window.agentApi.onTurnEnd(() => {
        if (!openRef.current || !cascadeSpeakingTurnRef.current) return;
        cascadeSpeakingTurnRef.current = false;
        const tail = cascadeChunkerRef.current.flush();
        for (const s of tail) enqueueCascadeSentence(s);
        void ttsQueueRef.current.then(() => {
          if (openRef.current && !playbackQueueRef.current?.isPlaying) {
            dispatch({ type: 'ASSISTANT_AUDIO_END' });
          }
        });
      });

      cascadeStreamUnsubsRef.current = [unsubToken, unsubTool, unsubAppend, unsubTurnEnd];
      dispatch({ type: 'CONNECTED' });

      const submitUtterance = async () => {
        const merged = concatInt16(cascadeChunksRef.current);
        cascadeChunksRef.current = [];
        cascadeHasSpeechRef.current = false;
        setUserSpeaking(false);
        if (merged.length < 16000 * 0.4) return;

        dispatch({ type: 'USER_SPEECH_END', statusText: 'Transcribing with Whisper…' });
        try {
          const wav = encodeWavBase64(merged, 16000);
          const transcribed = await window.agentApi.transcribeAudio({
            audioBase64: wav,
            mimeType: 'audio/wav',
          });
          const spoken = transcribed.text.trim();
          if (!spoken) {
            dispatch({ type: 'CONNECTED' });
            return;
          }
          upsertTranscript('user', spoken, true);

          let attachments: MessageAttachment[] | undefined;
          if (
            res.supportsVision &&
            (mediaRef.current.screenShareEnabled || mediaRef.current.cameraEnabled)
          ) {
            const snap = mediaRef.current.captureSnapshot();
            if (snap) {
              attachments = await window.agentApi.stageAttachmentBlobs(sessionNameRef.current, [
                {
                  name: `${snap.source}-frame-${Date.now()}.jpg`,
                  mimeType: 'image/jpeg',
                  kind: 'image',
                  data: snap.frame.jpegBase64,
                },
              ]);
            }
          }

          await dispatchCascadeTurn(spoken, attachments);
        } catch (e: unknown) {
          dispatch({
            type: 'ERROR',
            message: e instanceof Error ? e.message : 'Could not transcribe voice input.',
          });
        }
      };

      captureRef.current = await startAudioCapture(micStream, (samples, sampleRate) => {
        if (micMutedRef.current) {
          setInputLevel(0);
          return;
        }
        const level = computeRmsLevel(samples);
        setInputLevel(level);

        const pcm16 = downsampleTo16k(samples, sampleRate);
        const transition = vadRef.current.process(level, Date.now());

        if (transition === 'speech-start') {
          setUserSpeaking(true);
          if (playbackQueueRef.current?.isPlaying || cascadeSpeakingTurnRef.current) {
            stopAllSpeechOutput();
            cascadeSpeakingTurnRef.current = false;
            onInterrupt();
          }
          dispatch({ type: 'USER_SPEECH_START' });
        }

        if (vadRef.current.isSpeaking || transition === 'speech-start' || transition === 'speech-end') {
          cascadeChunksRef.current.push(pcm16);
          cascadeHasSpeechRef.current = true;
        } else if (cascadeChunksRef.current.length < 4) {
          cascadeChunksRef.current.push(pcm16);
          if (cascadeChunksRef.current.length > 4) cascadeChunksRef.current.shift();
        }

        if (transition === 'speech-end' && cascadeHasSpeechRef.current) {
          void submitUtterance();
        }
      });
    },
    [dispatchCascadeTurn, enqueueCascadeSentence, onInterrupt, stopAllSpeechOutput, upsertTranscript]
  );

  /** Start (or restart with a call-scoped engine override) Interactive Call Mode. */
  const startCall = useCallback(
    async (
      override?: { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' }
    ) => {
      teardownEngines();
      setOpen(true);
      setMinimized(false);
      setMicMuted(false);
      if (!override) setTranscript([]);
      dispatch({ type: 'START', statusText: 'Preparing voice session…' });

      try {
        const caps = await window.agentApi.getVoiceCapabilities(override);
        const res = caps.defaultCallResolution;
        setResolution(res);
        resolutionRef.current = res;

        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(preferredInputDeviceId ? { deviceId: { ideal: preferredInputDeviceId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        micStreamRef.current = micStream;

        if (res.engine === 'openai-realtime') {
          dispatch({ type: 'START', statusText: 'Connecting OpenAI Realtime…' });
          await startOpenAIRealtime(res, micStream);
        } else if (res.engine === 'gemini-live') {
          dispatch({ type: 'START', statusText: 'Connecting Gemini Live…' });
          await startGeminiLive(res, micStream);
        } else {
          dispatch({ type: 'START', statusText: `Starting Voice with ${res.badgeLabel}…` });
          await startCascadeCall(res, micStream);
        }
      } catch (e: unknown) {
        teardownEngines();
        const message =
          e instanceof Error && e.name === 'NotAllowedError'
            ? 'Microphone permission denied. Grant access in Settings → Voice & Crews or System Settings.'
            : e instanceof Error
              ? e.message
              : 'Could not start voice call.';
        dispatch({ type: 'ERROR', message });
      }
    },
    [preferredInputDeviceId, startCascadeCall, startGeminiLive, startOpenAIRealtime, teardownEngines]
  );

  const toggleMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      micMutedRef.current = next;
      if (micStreamRef.current) {
        for (const track of micStreamRef.current.getAudioTracks()) {
          track.enabled = !next;
        }
      }
      if (next) setInputLevel(0);
      return next;
    });
  }, []);

  /** Send a quick typed message while staying on the voice call. */
  const sendTextDuringCall = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean || !openRef.current) return;
      const res = resolutionRef.current;
      upsertTranscript('user', clean, true);
      if (res?.engine === 'gemini-live') {
        void window.agentApi.sendGeminiLiveText(clean);
      } else if (res?.engine === 'openai-realtime') {
        const dc = dataChannelRef.current;
        if (dc && dc.readyState === 'open') {
          dc.send(
            JSON.stringify({
              type: 'conversation.item.create',
              item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: clean }] },
            })
          );
          dc.send(JSON.stringify({ type: 'response.create' }));
        }
      } else {
        void dispatchCascadeTurn(clean);
      }
    },
    [dispatchCascadeTurn, upsertTranscript]
  );

  /** Capture a fresh high-res frame from active screen share or camera and ask FlexCrew about it immediately. */
  const snapAndAsk = useCallback(
    async (prompt = 'Look at what I am currently showing you and describe or help with it.') => {
      const res = resolutionRef.current;
      if (!res || !openRef.current) return;
      const snap = mediaRef.current.captureSnapshot();
      if (!snap) return;

      upsertTranscript('user', `[Shared ${snap.source} snapshot] ${prompt}`, true);
      if (res.engine === 'gemini-live') {
        await window.agentApi.sendGeminiLiveFrame(snap.frame.jpegBase64);
        await window.agentApi.sendGeminiLiveText(prompt);
      } else if (res.engine === 'openai-realtime') {
        const dc = dataChannelRef.current;
        if (dc && dc.readyState === 'open') {
          dc.send(
            JSON.stringify({
              type: 'conversation.item.create',
              item: {
                type: 'message',
                role: 'user',
                content: [
                  { type: 'input_text', text: prompt },
                  { type: 'input_image', image_url: snap.frame.dataUrl },
                ],
              },
            })
          );
          dc.send(JSON.stringify({ type: 'response.create' }));
        }
      } else {
        const attachments = await window.agentApi.stageAttachmentBlobs(sessionNameRef.current, [
          {
            name: `${snap.source}-snapshot-${Date.now()}.jpg`,
            mimeType: 'image/jpeg',
            kind: 'image',
            data: snap.frame.jpegBase64,
          },
        ]);
        await dispatchCascadeTurn(prompt, attachments);
      }
    },
    [dispatchCascadeTurn, upsertTranscript]
  );

  // Refresh call resolution badge whenever the user switches the active model in ModelPicker during a call.
  useEffect(() => {
    if (!open || !activeModel) return;
    if (resolutionRef.current?.engine === 'cascade' && resolutionRef.current.chatModel !== activeModel) {
      void window.agentApi.getVoiceCapabilities({ engine: 'cascade' }).then((caps) => {
        setResolution(caps.defaultCallResolution);
        resolutionRef.current = caps.defaultCallResolution;
      });
    }
  }, [open, activeModel]);

  // Reflect pending approvals immediately inside the Call state machine.
  useEffect(() => {
    if (!open) return;
    if (pendingApproval) {
      dispatch({ type: 'APPROVAL_NEEDED', label: 'Approval required to continue' });
    } else if (callState.phase === 'awaiting_approval') {
      dispatch({ type: 'APPROVAL_RESOLVED' });
    }
  }, [open, pendingApproval, callState.phase]);

  // Call keyboard shortcuts: M = mute/unmute, Esc = minimize to floating bar.
  useEffect(() => {
    if (!open || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'Escape' && !mediaRef.current.pickerOpen) {
        e.preventDefault();
        setMinimized(true);
      } else if (!inEditable && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, minimized, toggleMute]);

  // Sync live call telemetry to the host Presence Bus (drives floating Desktop Crew).
  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    if (now - lastPresenceSyncRef.current < 120 && callState.phase === 'listening') return;
    lastPresenceSyncRef.current = now;
    void window.agentApi.updateVoicePresence?.({
      callActive: true,
      callPhase: callState.phase,
      callStatusText: callState.statusText,
      micMuted,
      cameraEnabled: media.cameraEnabled,
      screenShareEnabled: media.screenShareEnabled,
      inputLevel,
      outputLevel,
      hasError: callState.phase === 'error',
    });
  }, [
    open,
    callState.phase,
    callState.statusText,
    micMuted,
    media.cameraEnabled,
    media.screenShareEnabled,
    inputLevel,
    outputLevel,
  ]);

  // Respond to actions triggered from the floating Desktop Crew window!
  useEffect(() => {
    if (!window.agentApi?.onCrewAction) return;
    return window.agentApi.onCrewAction(({ action }) => {
      if (action === 'start-call') {
        if (!openRef.current) void startCall();
        else setMinimized(false);
      } else if (action === 'toggle-mute') {
        if (openRef.current) toggleMute();
      } else if (action === 'toggle-screen') {
        if (openRef.current) {
          setMinimized(false);
          void mediaRef.current.openScreenPicker();
        }
      } else if (action === 'end-call') {
        if (openRef.current) endCall();
      } else if (action === 'open-settings') {
        onOpenSettings();
      }
    });
  }, [endCall, onOpenSettings, startCall, toggleMute]);

  useEffect(() => {
    return () => {
      teardownEngines();
    };
  }, [teardownEngines]);

  /** Immediately flush any buffered Cascade speech and send it to Whisper + Agent right now. */
  const flushSpeechNow = useCallback(() => {
    const merged = concatInt16(cascadeChunksRef.current);
    if (merged.length < 16000 * 0.25) return;
    cascadeChunksRef.current = [];
    cascadeHasSpeechRef.current = false;
    vadRef.current.reset();
    setUserSpeaking(false);
    dispatch({ type: 'USER_SPEECH_END', statusText: 'Transcribing with Whisper…' });
    const wav = encodeWavBase64(merged, 16000);
    void window.agentApi
      .transcribeAudio({ audioBase64: wav, mimeType: 'audio/wav' })
      .then(async (transcribed) => {
        const spoken = transcribed.text.trim();
        if (!spoken) {
          dispatch({ type: 'CONNECTED' });
          return;
        }
        upsertTranscript('user', spoken, true);
        await dispatchCascadeTurn(spoken);
      })
      .catch((e: unknown) => {
        dispatch({
          type: 'ERROR',
          message: e instanceof Error ? e.message : 'Could not transcribe voice input.',
        });
      });
  }, [dispatchCascadeTurn, upsertTranscript]);

  return {
    open,
    minimized,
    setMinimized,
    micMuted,
    captionsEnabled,
    setCaptionsEnabled,
    transcriptOpen,
    setTranscriptOpen,
    resolution,
    transcript,
    inputLevel,
    outputLevel,
    userSpeaking,
    callState,
    activeModel,
    agentProcessing,
    media,
    startCall,
    endCall,
    toggleMute,
    flushSpeechNow,
    sendTextDuringCall,
    snapAndAsk,
    openVoiceSettings: onOpenSettings,
  };
}
