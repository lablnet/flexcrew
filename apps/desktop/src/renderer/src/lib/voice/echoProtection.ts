/**
 * Keeps a Cascade (chat-model) voice call from hearing itself on speakers.
 *
 * FlexCrew plays its reply through the speakers while the microphone stays open, and browser echo
 * cancellation doesn't remove that audio. So:
 * - By default the mic pauses while FlexCrew is speaking, plus a short tail for room echo
 *   (`cascadeMicGate` → `paused`). The user cuts in with the Interrupt button or Space.
 * - With "Interrupt by talking" on (meant for headphones) the mic stays open and talking over
 *   FlexCrew interrupts it.
 * - In both modes `SpokenEchoFilter` drops a transcript that mostly repeats what FlexCrew just said.
 */

/**
 * Tracks whether FlexCrew is audible now or was within the last `tailMs` (sound still echoing in
 * the room, playback latency), so the mic doesn't open the instant playback stops.
 */
export class SpeakerTail {
  private lastAudibleAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly tailMs = 700) {}

  /** Report FlexCrew's current speaker level (0..1). */
  noteOutput(level: number, nowMs: number): void {
    if (level > 0.01) this.lastAudibleAt = nowMs;
  }

  /** True while FlexCrew is audible or was audible within the tail window. */
  isActive(nowMs: number): boolean {
    return nowMs - this.lastAudibleAt < this.tailMs;
  }

  /** FlexCrew was stopped on purpose (Interrupt): end the tail so the mic listens immediately. */
  clear(): void {
    this.lastAudibleAt = Number.NEGATIVE_INFINITY;
  }
}

/**
 * What a Cascade call does with mic audio right now:
 * - `listen`: normal speech detection. FlexCrew is silent, the user is mid-sentence, or the user
 *   chose to interrupt by talking (headphones), in which case speaking over FlexCrew cuts it off.
 * - `paused`: FlexCrew is speaking, so mic audio is ignored until it finishes or the user presses
 *   Interrupt. This is the default because the mic can't hear FlexCrew's own voice.
 */
export type CascadeMicGate = 'listen' | 'paused';

export function cascadeMicGate(input: {
  /** FlexCrew is speaking, about to speak, or just finished (speaker tail). */
  assistantAudible: boolean;
  /** The user's own utterance already started; never cut it off. */
  userTurnOpen: boolean;
  /** User setting: interrupt FlexCrew by talking (use with headphones). */
  interruptBySpeaking: boolean;
}): CascadeMicGate {
  if (!input.assistantAudible || input.userTurnOpen || input.interruptBySpeaking) return 'listen';
  return 'paused';
}

const WORD = /[\p{L}\p{N}']+/gu;

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).map((w) => w.replace(/'/g, ''));
}

function bigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < tokens.length; i++) out.push(`${tokens[i]} ${tokens[i + 1]}`);
  return out;
}

export interface SpokenEchoFilterOptions {
  /** How long spoken sentences are remembered. */
  windowMs?: number;
  /** Share of the transcript's word pairs that must match FlexCrew's recent speech to count as echo. */
  overlap?: number;
  /** Transcripts with fewer words are never treated as echo ("yes", "stop that"). */
  minWords?: number;
}

/**
 * Text-level backstop: remembers what FlexCrew recently said out loud and flags transcripts that
 * mostly repeat it. Word pairs (not single words) are compared, and short replies are never dropped,
 * so "yes", "no" or "stop" always get through even if FlexCrew used those words.
 */
export class SpokenEchoFilter {
  private readonly windowMs: number;
  private readonly overlap: number;
  private readonly minWords: number;
  private spoken: Array<{ atMs: number; pairs: string[] }> = [];

  constructor(options: SpokenEchoFilterOptions = {}) {
    this.windowMs = options.windowMs ?? 45_000;
    this.overlap = options.overlap ?? 0.6;
    this.minWords = options.minWords ?? 3;
  }

  /** Record a sentence FlexCrew is about to say. */
  remember(sentence: string, nowMs: number): void {
    const pairs = bigrams(words(sentence));
    if (pairs.length > 0) this.spoken.push({ atMs: nowMs, pairs });
    this.prune(nowMs);
  }

  /** True when the transcript mostly repeats what FlexCrew said recently. */
  isEcho(transcript: string, nowMs: number): boolean {
    this.prune(nowMs);
    const tokens = words(transcript);
    if (tokens.length < this.minWords || this.spoken.length === 0) return false;
    const recent = new Set(this.spoken.flatMap((s) => s.pairs));
    const pairs = bigrams(tokens);
    const matched = pairs.filter((p) => recent.has(p)).length;
    return matched / pairs.length >= this.overlap;
  }

  clear(): void {
    this.spoken = [];
  }

  private prune(nowMs: number): void {
    this.spoken = this.spoken.filter((s) => nowMs - s.atMs <= this.windowMs);
  }
}
