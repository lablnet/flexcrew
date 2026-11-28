/**
 * Run each streamed planner line once.
 *
 * Commands run as soon as their line is complete, so text the transport hands
 * over twice would run twice: a chunk delivered again, chunks out of order, a
 * reconnect or a retried turn that starts the reply over. `StreamGuard` turns
 * positioned chunks (`StreamDelta`) back into the reply's text, in order and
 * once:
 *
 * - a chunk it already has (same offset, same text) is dropped;
 * - a chunk ahead of a gap waits until the gap is filled;
 * - a new attempt passes on only text beyond what already ran, after checking
 *   it starts with that text. An attempt that disagrees with lines that
 *   already ran is a different plan: the guard reports `diverged` and passes
 *   nothing more, so the planner looks at the screen again instead of running
 *   half of two plans.
 *
 * Plain strings carry no position and pass straight through: a model may write
 * the same line twice on purpose (scroll down, then scroll down again).
 *
 * Offsets are string indices (UTF-16 code units) into one attempt's reply.
 */

/** A chunk of planner text that says where it belongs. */
export interface StreamDelta {
  text: string;
  /** Position of `text` in this attempt's reply. */
  offset: number;
  /** Starts at 0; a provider that starts the reply over counts it up. */
  attempt: number;
}

export type StreamChunk = string | StreamDelta;

/** Chunks waiting for a gap; beyond this the stream is broken. */
export const MAX_PENDING_CHUNKS = 256;

export const STREAM_DIVERGED = {
  negativeOffset: 'a chunk with a negative offset',
  conflictingText: 'the same part of the reply arrived with different text',
  outOfOrder: 'too many chunks out of order',
  restartedDifferently: 'the model started its reply over with different lines',
} as const;

export class StreamGuard {
  /** What was passed on: the reply as the parser sees it. */
  private passed = '';
  private attempt = 0;
  /** This attempt's text, contiguous from offset 0. */
  private got = '';
  private readonly pending = new Map<number, string>();
  private divergedReason: string | null = null;
  private counts = { repeats: 0, reordered: 0, restarts: 0 };

  /** The text passed on so far. */
  get text(): string {
    return this.passed;
  }

  /** Why the stream can no longer be trusted, or null. */
  get diverged(): string | null {
    return this.divergedReason;
  }

  /** Chunks still waiting for a gap that was never filled. */
  get missing(): number {
    return this.pending.size;
  }

  /** Chunks dropped as already seen, chunks that waited, attempts after the first. */
  get stats(): Readonly<{ repeats: number; reordered: number; restarts: number }> {
    return { ...this.counts };
  }

  /** The new text to pass on ("" when the chunk adds nothing yet). */
  feed(chunk: StreamChunk): string {
    if (this.divergedReason !== null) return '';
    if (typeof chunk === 'string') {
      this.got += chunk;
      return this.emit();
    }
    if (chunk.attempt < this.attempt) {
      this.counts.repeats++; // a late chunk from an attempt that was replaced
      return '';
    }
    if (chunk.attempt > this.attempt) {
      this.attempt = chunk.attempt;
      this.counts.restarts++;
      this.got = '';
      this.pending.clear();
    }
    const { offset, text } = chunk;
    if (!Number.isInteger(offset) || offset < 0) return this.stop(STREAM_DIVERGED.negativeOffset);
    const end = offset + text.length;
    const have = this.got.length;
    if (end <= have) {
      if (this.got.slice(offset, end) !== text) return this.stop(STREAM_DIVERGED.conflictingText);
      this.counts.repeats++;
      return '';
    }
    if (offset > have) return this.hold(offset, text);
    if (this.got.slice(offset) !== text.slice(0, have - offset)) return this.stop(STREAM_DIVERGED.conflictingText);
    this.got += text.slice(have - offset);
    if (!this.drain()) return '';
    return this.emit();
  }

  private hold(offset: number, text: string): string {
    const waiting = this.pending.get(offset);
    if (waiting !== undefined) {
      if (waiting !== text) return this.stop(STREAM_DIVERGED.conflictingText);
      this.counts.repeats++;
      return '';
    }
    if (this.pending.size >= MAX_PENDING_CHUNKS) return this.stop(STREAM_DIVERGED.outOfOrder);
    this.pending.set(offset, text);
    this.counts.reordered++;
    return '';
  }

  /** Join waiting chunks the received text now reaches. False when they conflict. */
  private drain(): boolean {
    while (this.pending.size > 0) {
      const ready = [...this.pending.keys()].filter((o) => o <= this.got.length).sort((a, b) => a - b);
      if (ready.length === 0) return true;
      for (const offset of ready) {
        const text = this.pending.get(offset) as string;
        this.pending.delete(offset);
        const have = this.got.length;
        if (offset + text.length <= have) {
          if (this.got.slice(offset, offset + text.length) !== text) {
            this.stop(STREAM_DIVERGED.conflictingText);
            return false;
          }
          continue;
        }
        if (this.got.slice(offset) !== text.slice(0, have - offset)) {
          this.stop(STREAM_DIVERGED.conflictingText);
          return false;
        }
        this.got += text.slice(have - offset);
      }
    }
    return true;
  }

  /** The part of this attempt beyond what already ran, once it agrees with what ran. */
  private emit(): string {
    if (this.divergedReason !== null) return '';
    const n = this.passed.length;
    if (this.got.length <= n) {
      if (this.passed.slice(0, this.got.length) !== this.got) return this.stop(STREAM_DIVERGED.restartedDifferently);
      return '';
    }
    if (this.got.slice(0, n) !== this.passed) return this.stop(STREAM_DIVERGED.restartedDifferently);
    const fresh = this.got.slice(n);
    this.passed = this.got;
    return fresh;
  }

  private stop(reason: string): string {
    this.divergedReason = reason;
    this.pending.clear();
    return '';
  }
}
