import { liveAnnouncementPrompt, type VoiceCallResolution } from '@flexcrew/core/services/voice/index.js';
import type { AgentApi } from '../../../../../shared/types/api.js';
import { ipcErrorMessage } from '../../ipcError.js';
import { startAudioCapture, startRemoteAudioMeter, type AudioCaptureHandle } from '../audioCaptureWorklet.js';
import type { SampledVideoFrame } from '../frameSampler.js';
import { FrameRateLimiter } from '../frameRateLimiter.js';
import { computeRmsLevel } from '../pcmAudio.js';
import {
  WORKSPACE_TASK_LABEL,
  throwIfCancelled,
  type CallEngine,
  type CallEngineEvent,
  type CallEngineSink,
  type CallMediaProbe,
  type VisualSource,
} from './types.js';

export type OpenAIRealtimeApi = Pick<AgentApi, 'createOpenAIRealtimeSession' | 'saveVoiceTranscript' | 'runVoiceAgentTask'>;

/** Live frames kept per minute; each one costs image tokens on every later response. */
export const OPENAI_LIVE_FRAMES_PER_MINUTE = 12;

/** Prefix of client event ids for housekeeping deletes; their (benign) errors are not call failures. */
const HOUSEKEEPING_EVENT_PREFIX = 'evt_fc_imgdel_';

type ServerEvent = Record<string, unknown> & { type?: unknown };

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);
}

function shortId(prefix: string, seq: number): string {
  // Realtime item ids are client-assignable but limited to 32 characters.
  return `${prefix}${seq.toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 32);
}

/**
 * OpenAI Realtime over WebRTC: the host mints a single-session ephemeral secret, the browser
 * negotiates SDP directly with OpenAI, and server events arrive on the `oai-events` data channel.
 * Workspace tool calls are bridged through the approval-checked FlexCrew agent.
 */
export class OpenAIRealtimeEngine implements CallEngine {
  readonly kind = 'openai-realtime' as const;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private stopRemoteMeter: (() => void) | null = null;
  private capture: AudioCaptureHandle | null = null;
  private sink: CallEngineSink | null = null;
  private disposed = false;
  private muted = false;
  private seq = 0;
  /** Id of the single retained live-frame item; replaced (deleted) when a newer frame is sent. */
  private liveImageItemId: string | null = null;
  private readonly frameLimiter = new FrameRateLimiter(OPENAI_LIVE_FRAMES_PER_MINUTE);

  constructor(
    private readonly resolution: VoiceCallResolution,
    private readonly api: OpenAIRealtimeApi,
    private readonly media: CallMediaProbe,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init)
  ) {}

  async start(mic: MediaStream, sink: CallEngineSink, signal: AbortSignal): Promise<void> {
    this.sink = sink;
    const tokenInfo = await this.api.createOpenAIRealtimeSession({
      model: this.resolution.voiceModel,
      hasScreenShare: this.media.hasScreenShare(),
      hasCamera: this.media.hasCamera(),
    });
    throwIfCancelled(signal, this.disposed);

    const pc = new RTCPeerConnection();
    this.pc = pc;
    const remoteAudio = document.createElement('audio');
    remoteAudio.autoplay = true;
    this.remoteAudio = remoteAudio;

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (!stream || this.disposed) return;
      remoteAudio.srcObject = stream;
      this.stopRemoteMeter?.();
      this.stopRemoteMeter = startRemoteAudioMeter(stream, (level) => this.emit({ type: 'output-level', level }));
    };

    for (const track of mic.getAudioTracks()) pc.addTrack(track, mic);

    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;
    dc.onopen = () => this.emit({ type: 'state', event: { type: 'CONNECTED' } });
    dc.onmessage = (message) => this.handleServerMessage(message.data);

    const offer = await pc.createOffer();
    throwIfCancelled(signal, this.disposed);
    await pc.setLocalDescription(offer);
    throwIfCancelled(signal, this.disposed);

    const sdpResponse = await this.fetchImpl(tokenInfo.sdpExchangeUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenInfo.ephemeralKey}`, 'Content-Type': 'application/sdp' },
      body: offer.sdp,
      signal,
    });
    throwIfCancelled(signal, this.disposed);
    if (!sdpResponse.ok) {
      throw new Error(`OpenAI Realtime WebRTC handshake failed (HTTP ${sdpResponse.status}).`);
    }
    const answerSdp = await sdpResponse.text();
    throwIfCancelled(signal, this.disposed);
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    throwIfCancelled(signal, this.disposed);

    // Off-main-thread mic level meter for the Orb / Desktop Crew (audio itself goes over WebRTC).
    const capture = await startAudioCapture(
      mic,
      (samples) => this.emit({ type: 'input-level', level: this.muted ? 0 : computeRmsLevel(samples) }),
      { signal }
    );
    if (this.disposed) {
      capture.dispose();
      throwIfCancelled(signal, true);
    }
    this.capture = capture;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.emit({ type: 'input-level', level: 0 });
  }

  /** Have the model say a status notice (another chat finished); it is not something the user said. */
  announce(text: string): boolean {
    if (this.disposed) return false;
    this.sendText(liveAnnouncementPrompt(text));
    return true;
  }

  sendText(text: string): void {
    this.send({
      type: 'conversation.item.create',
      item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    });
    this.send({ type: 'response.create' });
  }

  /**
   * Keep exactly one live frame in the model's conversation: frames are rate limited and the
   * previous frame item is deleted before a new one is added, so context stays bounded.
   */
  sendFrame(frame: SampledVideoFrame, _source: VisualSource): void {
    if (!this.channelOpen()) return;
    if (!this.frameLimiter.tryAcquire(Date.now())) return;
    const itemId = shortId('fcimg', ++this.seq);
    if (this.liveImageItemId) {
      this.send({
        type: 'conversation.item.delete',
        event_id: shortId(HOUSEKEEPING_EVENT_PREFIX, this.seq),
        item_id: this.liveImageItemId,
      });
    }
    this.send({
      type: 'conversation.item.create',
      item: { id: itemId, type: 'message', role: 'user', content: [{ type: 'input_image', image_url: frame.dataUrl }] },
    });
    this.liveImageItemId = itemId;
  }

  async askAboutFrame(frame: SampledVideoFrame, _source: VisualSource, prompt: string): Promise<void> {
    this.send({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text', text: prompt },
          { type: 'input_image', image_url: frame.dataUrl },
        ],
      },
    });
    this.send({ type: 'response.create' });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sink = null;
    this.stopRemoteMeter?.();
    this.stopRemoteMeter = null;
    this.capture?.dispose();
    this.capture = null;
    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onmessage = null;
      try { this.dc.close(); } catch { /* ignore */ }
      this.dc = null;
    }
    if (this.pc) {
      this.pc.ontrack = null;
      try { this.pc.close(); } catch { /* ignore */ }
      this.pc = null;
    }
    if (this.remoteAudio) {
      this.remoteAudio.srcObject = null;
      this.remoteAudio = null;
    }
  }

  private emit(event: CallEngineEvent): void {
    if (!this.disposed) this.sink?.emit(event);
  }

  private channelOpen(): boolean {
    return !this.disposed && this.dc?.readyState === 'open';
  }

  private send(event: Record<string, unknown>): void {
    if (this.channelOpen()) this.dc!.send(JSON.stringify(event));
  }

  private handleServerMessage(raw: unknown): void {
    let data: ServerEvent;
    try {
      data = JSON.parse(asString(raw)) as ServerEvent;
    } catch {
      return;
    }
    const type = asString(data.type);
    const model = this.resolution.voiceModel;

    switch (type) {
      case 'input_audio_buffer.speech_started':
        this.emit({ type: 'user-speaking', speaking: true });
        this.emit({ type: 'state', event: { type: 'USER_SPEECH_START' } });
        return;
      case 'input_audio_buffer.speech_stopped':
        this.emit({ type: 'user-speaking', speaking: false });
        this.emit({ type: 'state', event: { type: 'USER_SPEECH_END', statusText: 'Thinking…' } });
        return;
      case 'conversation.item.input_audio_transcription.completed': {
        const text = asString(data.transcript).trim();
        if (!text) return;
        this.emit({ type: 'transcript', role: 'user', text, final: true });
        void this.api.saveVoiceTranscript('user', text, model).catch(() => {});
        return;
      }
      case 'response.audio_transcript.delta':
      case 'response.output_audio_transcript.delta': {
        const delta = asString(data.delta);
        if (!delta) return;
        this.emit({ type: 'state', event: { type: 'ASSISTANT_AUDIO_START' } });
        this.emit({ type: 'transcript', role: 'assistant', text: delta, final: false, appendDelta: true });
        return;
      }
      case 'response.audio_transcript.done':
      case 'response.output_audio_transcript.done': {
        const text = asString(data.transcript).trim();
        if (!text) return;
        this.emit({ type: 'transcript', role: 'assistant', text, final: true });
        void this.api.saveVoiceTranscript('assistant', text, model).catch(() => {});
        return;
      }
      case 'output_audio_buffer.stopped':
      case 'response.done':
        this.emit({ type: 'state', event: { type: 'ASSISTANT_AUDIO_END' } });
        return;
      case 'response.function_call_arguments.done':
        this.handleFunctionCall(asString(data.call_id), asString(data.name) || 'run_flexcrew_task', asString(data.arguments));
        return;
      case 'error': {
        const error = (data.error ?? {}) as Record<string, unknown>;
        if (asString(error.event_id).startsWith(HOUSEKEEPING_EVENT_PREFIX)) return;
        this.emit({ type: 'state', event: { type: 'ERROR', message: asString(error.message) || 'OpenAI Realtime session error.' } });
        return;
      }
      default:
        return;
    }
  }

  /** Run a model-requested tool and always answer the call id, even on failure, so the model never stalls. */
  private handleFunctionCall(callId: string, name: string, rawArgs: string): void {
    let task = '';
    let newSession = false;
    try {
      const args = JSON.parse(rawArgs || '{}') as { task?: unknown; new_session?: unknown };
      task = args.task?.toString() ?? '';
      newSession = args.new_session === true;
    } catch {
      task = rawArgs;
    }

    if (name !== 'run_flexcrew_task' || !task.trim()) {
      this.replyToFunctionCall(callId, `Error: unsupported tool "${name}" or empty task.`);
      return;
    }

    this.emit({ type: 'state', event: { type: 'TOOL_START', label: WORKSPACE_TASK_LABEL } });
    this.emit({ type: 'transcript', role: 'tool', text: `Running task: ${task}`, final: true });
    this.api
      .runVoiceAgentTask(task, { newSession })
      .catch((e: unknown) => `Error: the workspace task failed — ${ipcErrorMessage(e, 'unknown error')}`)
      .then((output) => {
        if (this.disposed) return;
        this.emit({ type: 'state', event: { type: 'TOOL_END' } });
        this.replyToFunctionCall(callId, output);
      });
  }

  private replyToFunctionCall(callId: string, output: string): void {
    if (!callId) return;
    this.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output } });
    this.send({ type: 'response.create' });
  }
}
