import { liveAnnouncementPrompt, type VoiceCallResolution } from '@flexcrew/core/services/voice/index.js';
import type { AgentApi } from '../../../../../shared/types/api.js';
import type { GeminiLiveEvent } from '../../../../../shared/types/voice.js';
import { ipcErrorMessage } from '../../ipcError.js';
import { startAudioCapture, type AudioCaptureHandle } from '../audioCaptureWorklet.js';
import type { SampledVideoFrame } from '../frameSampler.js';
import { VoicePlaybackQueue, computeRmsLevel, downsampleTo16k, int16ToBase64 } from '../pcmAudio.js';
import {
  WORKSPACE_TASK_LABEL,
  throwIfCancelled,
  type CallEngine,
  type CallEngineEvent,
  type CallEngineSink,
  type CallMediaProbe,
  type VisualSource,
} from './types.js';

export type GeminiLiveApi = Pick<
  AgentApi,
  | 'startGeminiLive'
  | 'stopGeminiLive'
  | 'onGeminiLiveEvent'
  | 'sendGeminiLiveAudio'
  | 'sendGeminiLiveFrame'
  | 'sendGeminiLiveText'
  | 'sendGeminiLiveToolResponse'
  | 'saveVoiceTranscript'
  | 'runVoiceAgentTask'
>;

/**
 * Gemini Live: the BidiGenerateContent WebSocket (and its API key) stays in the main process;
 * the renderer streams 16 kHz PCM up over IPC and plays the 24 kHz PCM that comes back.
 */
export class GeminiLiveEngine implements CallEngine {
  readonly kind = 'gemini-live' as const;

  private sink: CallEngineSink | null = null;
  private playback: VoicePlaybackQueue | null = null;
  private capture: AudioCaptureHandle | null = null;
  private unsubscribe: (() => void) | null = null;
  private disposed = false;
  private muted = false;
  private pendingUserText = '';
  private pendingAssistantText = '';

  constructor(
    private readonly resolution: VoiceCallResolution,
    private readonly api: GeminiLiveApi,
    private readonly media: CallMediaProbe
  ) {}

  async start(mic: MediaStream, sink: CallEngineSink, signal: AbortSignal): Promise<void> {
    this.sink = sink;
    this.playback = new VoicePlaybackQueue((playing, level) => {
      this.emit({ type: 'output-level', level: playing ? level : 0 });
      this.emit({ type: 'state', event: { type: playing ? 'ASSISTANT_AUDIO_START' : 'ASSISTANT_AUDIO_END' } });
    });
    this.unsubscribe = this.api.onGeminiLiveEvent((event) => this.handleEvent(event));

    await this.api.startGeminiLive({
      model: this.resolution.voiceModel,
      hasScreenShare: this.media.hasScreenShare(),
      hasCamera: this.media.hasCamera(),
    });
    throwIfCancelled(signal, this.disposed);
    this.emit({ type: 'state', event: { type: 'CONNECTED' } });

    const capture = await startAudioCapture(
      mic,
      (samples, sampleRate) => {
        if (this.disposed) return;
        if (this.muted) return;
        this.emit({ type: 'input-level', level: computeRmsLevel(samples) });
        void this.api.sendGeminiLiveAudio(int16ToBase64(downsampleTo16k(samples, sampleRate))).catch(() => {});
      },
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
    if (!this.disposed) void this.api.sendGeminiLiveText(text).catch(() => {});
  }

  sendFrame(frame: SampledVideoFrame, _source: VisualSource): void {
    if (!this.disposed) void this.api.sendGeminiLiveFrame(frame.jpegBase64).catch(() => {});
  }

  async askAboutFrame(frame: SampledVideoFrame, _source: VisualSource, prompt: string): Promise<void> {
    if (this.disposed) return;
    await this.api.sendGeminiLiveFrame(frame.jpegBase64);
    if (this.disposed) return;
    await this.api.sendGeminiLiveText(prompt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sink = null;
    // Unsubscribe first so the 'closed' event caused by stopping is not reported as a failure.
    this.unsubscribe?.();
    this.unsubscribe = null;
    void this.api.stopGeminiLive().catch(() => {});
    this.capture?.dispose();
    this.capture = null;
    this.playback?.dispose();
    this.playback = null;
  }

  private emit(event: CallEngineEvent): void {
    if (!this.disposed) this.sink?.emit(event);
  }

  private handleEvent(event: GeminiLiveEvent): void {
    if (this.disposed) return;
    const model = this.resolution.voiceModel;
    switch (event.type) {
      case 'ready':
        this.emit({ type: 'state', event: { type: 'CONNECTED' } });
        return;
      case 'audio':
        this.playback?.enqueuePcm24k(event.pcm24kBase64);
        return;
      case 'interrupted':
        this.playback?.flush();
        this.emit({ type: 'state', event: { type: 'USER_SPEECH_START' } });
        return;
      case 'user-transcript':
        this.pendingUserText += event.text;
        this.emit({ type: 'transcript', role: 'user', text: this.pendingUserText, final: false });
        return;
      case 'assistant-transcript':
        this.pendingAssistantText += event.text;
        this.emit({ type: 'transcript', role: 'assistant', text: this.pendingAssistantText, final: false });
        return;
      case 'turn-complete': {
        const user = this.pendingUserText.trim();
        const assistant = this.pendingAssistantText.trim();
        this.pendingUserText = '';
        this.pendingAssistantText = '';
        if (user) {
          this.emit({ type: 'transcript', role: 'user', text: user, final: true });
          void this.api.saveVoiceTranscript('user', user, model).catch(() => {});
        }
        if (assistant) {
          this.emit({ type: 'transcript', role: 'assistant', text: assistant, final: true });
          void this.api.saveVoiceTranscript('assistant', assistant, model).catch(() => {});
        }
        if (!this.playback?.isPlaying) this.emit({ type: 'state', event: { type: 'ASSISTANT_AUDIO_END' } });
        return;
      }
      case 'tool-call':
        this.runTool(event.callId, event.name, String(event.args?.task ?? ''), event.args?.new_session === true);
        return;
      case 'error':
        this.emit({ type: 'state', event: { type: 'ERROR', message: event.message } });
        return;
      case 'closed':
        this.emit({ type: 'state', event: { type: 'ERROR', message: 'Gemini Live session disconnected.' } });
        return;
    }
  }

  /** Bridge a tool call through the approval-checked agent and always answer it, even on failure. */
  private runTool(callId: string, name: string, task: string, newSession = false): void {
    if (!task.trim()) {
      void this.api.sendGeminiLiveToolResponse(callId, name, 'Error: empty task.').catch(() => {});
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
        void this.api.sendGeminiLiveToolResponse(callId, name, output).catch(() => {});
      });
  }
}
