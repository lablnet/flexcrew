import { StreamingSentenceChunker, type VoiceCallResolution } from '@flexcrew/core/services/voice/index.js';
import type { MessageAttachment } from '../../../../../shared/types.js';
import type { AgentApi } from '../../../../../shared/types/api.js';
import { ipcErrorMessage } from '../../ipcError.js';
import { startAudioCapture, type AudioCaptureHandle } from '../audioCaptureWorklet.js';
import type { SampledVideoFrame } from '../frameSampler.js';
import { VoicePlaybackQueue, computeRmsLevel, downsampleTo16k, encodeWavBase64 } from '../pcmAudio.js';
import { MIN_VOICED_SAMPLES_16K, VadSegmenter } from '../vadSegmenter.js';
import { EchoGuard, SpokenEchoFilter, cascadeMicGate } from '../echoGuard.js';
import { CascadeSpeechQueue } from './cascadeTts.js';
import {
  throwIfCancelled,
  type CallEngine,
  type CallEngineEvent,
  type CallEngineSink,
  type CallMediaProbe,
  type VisualSource,
} from './types.js';

export type CascadeApi = Pick<
  AgentApi,
  | 'transcribeAudio'
  | 'synthesizeSpeech'
  | 'sendVoiceCascadeTurn'
  | 'stageAttachmentBlobs'
  | 'onStreamToken'
  | 'onToolStart'
  | 'onAppendMessage'
  | 'onTurnEnd'
>;

const SAMPLE_RATE = 16_000;
/** Utterances shorter than this after end-of-speech are treated as noise. */
const MIN_UTTERANCE_SAMPLES = SAMPLE_RATE * 0.4;
/** "Send now" accepts slightly shorter phrases because the user asked explicitly. */
const MIN_MANUAL_FLUSH_SAMPLES = SAMPLE_RATE * 0.25;

/**
 * Universal Cascade call: AudioWorklet capture → VAD segmentation → host STT → a normal
 * FlexCrew agent turn (the user's exact chat model, approvals included) → streaming TTS.
 * Speaking over the assistant (barge-in) cancels playback and interrupts the agent turn.
 * On speakers the mic also hears FlexCrew's own voice. By default the mic pauses while FlexCrew
 * speaks and the user cuts in with `interrupt()` (the Interrupt button). With "interrupt by talking"
 * on, `EchoGuard` ignores mic audio that isn't clearly louder than the echo instead. Either way
 * `SpokenEchoFilter` drops transcripts that repeat FlexCrew.
 */
export class CascadeEngine implements CallEngine {
  readonly kind = 'cascade' as const;

  private sink: CallEngineSink | null = null;
  private capture: AudioCaptureHandle | null = null;
  private playback: VoicePlaybackQueue | null = null;
  private speech: CascadeSpeechQueue | null = null;
  private unsubscribers: Array<() => void> = [];
  private readonly segmenter = new VadSegmenter({ vad: { silenceHangoverMs: 850, maxUtteranceMs: 18_000 }, minVoicedSamples: MIN_VOICED_SAMPLES_16K });
  private readonly chunker = new StreamingSentenceChunker();
  private readonly echoGuard = new EchoGuard<Int16Array>();
  private readonly spokenEcho = new SpokenEchoFilter();
  /** FlexCrew's current speaker level (0..1), the reference the echo guard compares the mic against. */
  private outputLevel = 0;
  /** True from the moment the user's own speech is detected until that utterance is handed off. */
  private userTurnOpen = false;
  /** True while the agent turn we started is still producing a reply we should speak. */
  private replyActive = false;
  private disposed = false;
  private muted = false;

  constructor(
    private readonly resolution: VoiceCallResolution,
    private readonly api: CascadeApi,
    private readonly media: CallMediaProbe,
    private readonly sessionName: () => string,
    private readonly interruptBySpeaking: () => boolean = () => false,
    private readonly speechSynthesis: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis
      : null
  ) {}

  async start(mic: MediaStream, sink: CallEngineSink, signal: AbortSignal): Promise<void> {
    this.sink = sink;
    const playback = new VoicePlaybackQueue((playing, level) => {
      this.noteOutput(playing ? level : 0);
      this.emit({ type: 'output-level', level: playing ? level : 0 });
      this.emit({ type: 'state', event: { type: playing ? 'ASSISTANT_AUDIO_START' : 'ASSISTANT_AUDIO_END' } });
    });
    this.playback = playback;
    this.speech = new CascadeSpeechQueue({
      synthesize: (text) => this.api.synthesizeSpeech({ text }),
      playback,
      speechSynthesis: this.speechSynthesis,
      onSpeechStart: () => this.emit({ type: 'state', event: { type: 'ASSISTANT_AUDIO_START' } }),
      onLevel: (level) => {
        this.noteOutput(level);
        this.emit({ type: 'output-level', level });
      },
      // Not a call-ending error: the reply is still shown as text, so surface it in the transcript.
      onError: (message) => this.emit({ type: 'transcript', role: 'tool', text: `Voice output unavailable: ${message}`, final: true }),
    });
    this.subscribeToAgentStream();
    this.emit({ type: 'state', event: { type: 'CONNECTED' } });

    const capture = await startAudioCapture(mic, (samples, sampleRate) => this.onSamples(samples, sampleRate), { signal });
    if (this.disposed) {
      capture.dispose();
      throwIfCancelled(signal, true);
    }
    this.capture = capture;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.segmenter.reset();
      this.echoGuard.resetConfirmation();
      this.userTurnOpen = false;
      this.emit({ type: 'user-speaking', speaking: false });
      this.emit({ type: 'input-level', level: 0 });
    }
  }

  sendText(text: string): void {
    void this.dispatchTurn(text).catch((e: unknown) => this.fail(e, 'Could not send your message.'));
  }

  sendFrame(): void {
    // Cascade has no live vision stream; frames are attached per turn instead.
  }

  async askAboutFrame(frame: SampledVideoFrame, source: VisualSource, prompt: string): Promise<void> {
    const attachments = await this.stageFrame(frame, source, 'snapshot');
    if (this.disposed) return;
    await this.dispatchTurn(prompt, attachments);
  }

  flushSpeechNow(): void {
    const segment = this.segmenter.flush();
    this.userTurnOpen = false;
    if (!segment || segment.length < MIN_MANUAL_FLUSH_SAMPLES) return;
    this.emit({ type: 'user-speaking', speaking: false });
    void this.submitUtterance(segment);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sink = null;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.capture?.dispose();
    this.capture = null;
    this.speech?.dispose();
    this.speech = null;
    this.playback?.dispose();
    this.playback = null;
    this.segmenter.reset();
    this.chunker.reset();
    this.spokenEcho.clear();
  }

  private emit(event: CallEngineEvent): void {
    if (!this.disposed) this.sink?.emit(event);
  }

  private fail(error: unknown, fallback: string): void {
    this.emit({ type: 'state', event: { type: 'ERROR', message: ipcErrorMessage(error, fallback) } });
  }

  private subscribeToAgentStream(): void {
    this.unsubscribers = [
      this.api.onStreamToken(({ token, full }) => {
        if (this.disposed || !this.replyActive) return;
        this.emit({ type: 'transcript', role: 'assistant', text: full, final: false });
        for (const sentence of this.chunker.push(token)) this.speak(sentence);
      }),
      this.api.onToolStart(({ action, target }) => {
        if (this.disposed || !this.replyActive) return;
        const label = target ? `${action} ${target}` : action;
        this.emit({ type: 'state', event: { type: 'TOOL_START', label } });
        this.emit({ type: 'transcript', role: 'tool', text: label, final: true });
      }),
      this.api.onAppendMessage((message) => {
        if (this.disposed || !this.replyActive) return;
        if (message.role === 'assistant' && message.content.trim()) {
          this.emit({ type: 'transcript', role: 'assistant', text: message.content, final: true });
        }
      }),
      this.api.onTurnEnd(() => {
        if (this.disposed || !this.replyActive) return;
        this.replyActive = false;
        this.emit({ type: 'state', event: { type: 'TOOL_END' } });
        for (const sentence of this.chunker.flush()) this.speak(sentence);
        void this.speech?.whenIdle().then(() => {
          if (!this.disposed && !this.playback?.isPlaying) {
            this.emit({ type: 'state', event: { type: 'ASSISTANT_AUDIO_END' } });
            this.emit({ type: 'state', event: { type: 'LISTENING' } });
          }
        });
      }),
    ];
  }

  /** Queue a sentence for speech and remember it so its echo can be recognised later. */
  private speak(sentence: string): void {
    this.spokenEcho.remember(sentence, Date.now());
    this.speech?.enqueue(sentence);
  }

  private noteOutput(level: number): void {
    this.outputLevel = level;
    this.echoGuard.noteOutput(level, Date.now());
  }

  private onSamples(samples: Float32Array, sampleRate: number): void {
    if (this.disposed || this.muted) return;
    const level = computeRmsLevel(samples);
    const now = Date.now();

    const gate = cascadeMicGate({
      assistantAudible: !!this.speech?.isBusy || this.echoGuard.isActive(now),
      userTurnOpen: this.userTurnOpen,
      interruptBySpeaking: this.interruptBySpeaking(),
    });
    if (gate === 'paused') {
      // FlexCrew is talking: don't listen (it would hear itself). The meter shows the mic as idle.
      this.emit({ type: 'input-level', level: 0 });
      return;
    }
    this.emit({ type: 'input-level', level });
    const pcm = downsampleTo16k(samples, sampleRate);
    // Interrupt-by-talking: only clearly-louder-than-echo audio may reach speech detection.
    if (gate === 'guard') {
      const verdict = this.echoGuard.assess(pcm, level, this.outputLevel, (samples.length / sampleRate) * 1000, now);
      if (verdict.kind !== 'barge-in') return;
      this.bargeIn();
      this.segmenter.reset();
      // Replay what was heard while confirming so the start of the user's words isn't lost.
      for (const item of verdict.buffered) this.feedSegmenter(item.chunk, item.level, item.atMs);
      return;
    }
    this.feedSegmenter(pcm, level, now);
  }

  private feedSegmenter(pcm: Int16Array, level: number, now: number): void {
    const { transition, segment } = this.segmenter.process(pcm, level, now);
    if (transition === 'speech-start') {
      this.userTurnOpen = true;
      this.emit({ type: 'user-speaking', speaking: true });
      if (this.speech?.isBusy || this.replyActive) this.bargeIn();
      this.emit({ type: 'state', event: { type: 'USER_SPEECH_START' } });
    }
    if (transition === 'speech-end') this.userTurnOpen = false;
    if (segment) {
      this.emit({ type: 'user-speaking', speaking: false });
      if (segment.length >= MIN_UTTERANCE_SAMPLES) void this.submitUtterance(segment);
    }
  }

  /** Interrupt button: stop the reply and listen right away (no echo tail to wait out). */
  interrupt(): void {
    if (this.disposed) return;
    if (this.speech?.isBusy || this.replyActive) this.bargeIn();
    this.echoGuard.clearAudible();
    this.segmenter.reset();
    this.userTurnOpen = false;
    this.emit({ type: 'state', event: { type: 'LISTENING' } });
  }

  /** User spoke over the reply: silence it now and ask the host to stop the agent turn. */
  private bargeIn(): void {
    this.speech?.cancel();
    this.chunker.reset();
    this.replyActive = false;
    this.emit({ type: 'barge-in' });
  }

  private async submitUtterance(pcm16: Int16Array): Promise<void> {
    this.emit({ type: 'state', event: { type: 'USER_SPEECH_END', statusText: 'Transcribing…' } });
    try {
      const transcribed = await this.api.transcribeAudio({
        audioBase64: encodeWavBase64(pcm16, SAMPLE_RATE),
        mimeType: 'audio/wav',
      });
      if (this.disposed) return;
      const spoken = transcribed.text.trim();
      // Backstop for echo the level guard let through (very loud speakers): FlexCrew repeating itself.
      if (!spoken || this.spokenEcho.isEcho(spoken, Date.now())) {
        this.emit({ type: 'state', event: { type: 'LISTENING' } });
        return;
      }
      this.emit({ type: 'transcript', role: 'user', text: spoken, final: true });

      let attachments: MessageAttachment[] | undefined;
      const snapshot = this.resolution.supportsVision ? this.media.captureSnapshot() : null;
      if (snapshot) attachments = await this.stageFrame(snapshot.frame, snapshot.source, 'frame');
      if (this.disposed) return;
      await this.dispatchTurn(spoken, attachments);
    } catch (e: unknown) {
      if (!this.disposed) this.fail(e, 'Could not transcribe voice input.');
    }
  }

  private stageFrame(frame: SampledVideoFrame, source: VisualSource, label: string): Promise<MessageAttachment[]> {
    return this.api.stageAttachmentBlobs(this.sessionName(), [
      { name: `${source}-${label}-${Date.now()}.jpg`, mimeType: 'image/jpeg', kind: 'image', data: frame.jpegBase64 },
    ]);
  }

  private async dispatchTurn(text: string, attachments?: MessageAttachment[]): Promise<void> {
    if (this.disposed) return;
    this.chunker.reset();
    this.speech?.beginTurn();
    this.replyActive = true;
    this.emit({ type: 'state', event: { type: 'THINKING' } });
    await this.api.sendVoiceCascadeTurn({
      text,
      attachments,
      hasScreenShare: this.media.hasScreenShare(),
      hasCamera: this.media.hasCamera(),
    });
  }
}
