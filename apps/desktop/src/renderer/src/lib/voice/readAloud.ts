import { StreamingSentenceChunker } from '@flexcrew/core/services/voice/index.js';
import type { SynthesizeSpeechOutput } from '../../../../shared/types/voice.js';
import { CascadeSpeechQueue } from './engines/cascadeTts.js';
import { VoicePlaybackQueue } from './pcmAudio.js';

/**
 * "Read aloud" for chat messages: speaks one message at a time with the reply voice chosen in
 * Settings → Voice (the host applies the saved voice and speech service when none is given).
 *
 * Text goes through the same sentence chunker as voice calls, so markdown, links and code blocks
 * are spoken naturally, and each sentence is synthesized and played in order: speech starts after
 * the first sentence instead of waiting for the whole reply.
 *
 * The snapshot also tracks which sentence is audible right now (`sentenceIndex` into `sentences`)
 * so the message can highlight it while it is read. The speech queue reports how long until each
 * sentence starts; the player waits that long before advancing, so the highlight follows the voice.
 */

export type ReadAloudStatus = 'idle' | 'loading' | 'playing';

export interface ReadAloudSnapshot {
  /** Key of the message being read (or loading), null when nothing is. */
  activeKey: string | null;
  status: ReadAloudStatus;
  /** Last failure, tied to the message it happened on, until that message is played again. */
  error: { key: string; message: string } | null;
  /** Index into `sentences` of the sentence being heard now; null before the first one starts. */
  sentenceIndex: number | null;
  /** Speakable sentences of the active message, in reading order (empty when idle). */
  sentences: readonly string[];
}

export interface ReadAloudDeps {
  synthesize: (text: string) => Promise<SynthesizeSpeechOutput>;
  createPlayback: (onStateChange: (playing: boolean) => void) => VoicePlaybackQueue;
  /** Browser speech used when the host returns text only (computer's built-in voice). */
  speechSynthesis: SpeechSynthesis | null;
  /** Timer functions (injectable for tests); default to the global setTimeout/clearTimeout. */
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const NO_SENTENCES: readonly string[] = Object.freeze([]);

const IDLE: ReadAloudSnapshot = { activeKey: null, status: 'idle', error: null, sentenceIndex: null, sentences: NO_SENTENCES };

/** The key a message is read under; shared by the button and the highlight so they always agree. */
export function readAloudKey(text: string): string {
  // The message text identifies it; identical replies share state, which is harmless.
  return text;
}

/** Split a message into speakable sentences (markdown stripped, code blocks summarised). */
export function speakableSentences(text: string): string[] {
  const chunker = new StreamingSentenceChunker();
  return [...chunker.push(text), ...chunker.flush()].map((s) => s.trim()).filter(Boolean);
}

export class ReadAloudPlayer {
  private snapshot: ReadAloudSnapshot = IDLE;
  private readonly listeners = new Set<() => void>();
  private playback: VoicePlaybackQueue | null = null;
  private speech: CascadeSpeechQueue | null = null;
  /** Bumped on every play/stop so late callbacks from an earlier message are ignored. */
  private run = 0;
  /** Pending "advance the highlight" timers for the current message. */
  private readonly timers = new Set<unknown>();

  constructor(private readonly deps: ReadAloudDeps) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ReadAloudSnapshot => this.snapshot;

  /** Play this message, or stop it if it's the one already playing. */
  toggle(key: string, text: string): void {
    if (this.snapshot.activeKey === key) {
      this.stop();
      return;
    }
    this.play(key, text);
  }

  /** Stop whatever is being read. */
  stop(): void {
    this.run++;
    this.clearTimers();
    this.speech?.cancel();
    this.set({ ...IDLE, error: this.snapshot.error });
  }

  private play(key: string, text: string): void {
    this.stop();
    const sentences = speakableSentences(text);
    if (sentences.length === 0) return;
    const run = this.run;
    const speech = this.ensureSpeech();
    this.set({ activeKey: key, status: 'loading', error: null, sentenceIndex: null, sentences: Object.freeze(sentences) });
    speech.beginTurn();
    for (const sentence of sentences) speech.enqueue(sentence);
    void speech.whenIdle().then(() => {
      // Everything is scheduled; finish now unless audio is still playing (its end finishes instead).
      if (run === this.run && !this.playback?.isPlaying) this.finish(run);
    });
  }

  private ensureSpeech(): CascadeSpeechQueue {
    if (this.speech) return this.speech;
    const playback = this.deps.createPlayback((playing) => {
      if (this.snapshot.activeKey === null) return;
      if (playing) this.markPlaying();
      else if (!this.speech?.isBusy) this.finish(this.run);
    });
    this.playback = playback;
    this.speech = new CascadeSpeechQueue({
      synthesize: this.deps.synthesize,
      playback,
      speechSynthesis: this.deps.speechSynthesis,
      onSpeechStart: () => {},
      onLevel: (level) => {
        if (level > 0) this.markPlaying();
      },
      // The queue numbers sentences per turn, and play() enqueues exactly `sentences` in one turn.
      onSentenceStart: (index, _sentence, startInMs) => this.scheduleSentence(this.run, index, startInMs),
      onError: (message) => {
        const key = this.snapshot.activeKey;
        this.run++;
        this.clearTimers();
        this.speech?.cancel();
        this.set({ ...IDLE, error: key ? { key, message } : null });
      },
    });
    return this.speech;
  }

  /** Move the highlight to sentence `index` once it becomes audible, `startInMs` from now. */
  private scheduleSentence(run: number, index: number, startInMs: number): void {
    if (run !== this.run || this.snapshot.activeKey === null) return;
    const advance = () => {
      if (run !== this.run || this.snapshot.activeKey === null) return;
      if (index < 0 || index >= this.snapshot.sentences.length || this.snapshot.sentenceIndex === index) return;
      this.set({ ...this.snapshot, sentenceIndex: index });
    };
    if (!(startInMs > 0)) {
      advance();
      return;
    }
    const setTimer = this.deps.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
    const handle = setTimer(() => {
      this.timers.delete(handle);
      advance();
    }, startInMs);
    this.timers.add(handle);
  }

  private clearTimers(): void {
    const clearTimer = this.deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    for (const handle of this.timers) clearTimer(handle);
    this.timers.clear();
  }

  private markPlaying(): void {
    if (this.snapshot.activeKey !== null && this.snapshot.status !== 'playing') {
      this.set({ ...this.snapshot, status: 'playing' });
    }
  }

  private finish(run: number): void {
    if (run !== this.run || this.snapshot.activeKey === null) return;
    this.clearTimers();
    this.set(IDLE);
  }

  private set(next: ReadAloudSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

let shared: ReadAloudPlayer | null = null;

/** The app-wide player, so starting one message stops any other. */
export function getReadAloudPlayer(): ReadAloudPlayer {
  shared ??= new ReadAloudPlayer({
    // The main window's API, or the Flex Pilot bar's, which reads its spoken tasks' answers aloud.
    synthesize: (text) => (window.agentApi ?? window.flexPilotBarApi!).synthesizeSpeech({ text }),
    createPlayback: (onStateChange) => new VoicePlaybackQueue((playing) => onStateChange(playing)),
    speechSynthesis: typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null,
  });
  return shared;
}
