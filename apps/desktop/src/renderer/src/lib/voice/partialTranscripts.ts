/**
 * When to show the words of a spoken request while it is still being said: the speech so far is
 * transcribed about once a second, one transcription at a time, and only the newest result of
 * the request now being said is shown (the reference's partial transcripts). A result that comes
 * back after the request ended, after the speaker started a new request or after an older
 * transcription was overtaken is dropped, so a partial can never replace the final words. Pure:
 * the caller transcribes and passes the clock.
 */

export const PARTIAL_TRANSCRIPTS = {
  /** Speech this long since the last partial (or since speech began) asks for the next one. */
  everyMs: 1000,
} as const;

export class PartialTranscripts {
  private lastAt = 0;
  private ticket = 0;
  private pending: number | null = null;
  private stopped = true;

  constructor(private readonly options: { everyMs: number } = PARTIAL_TRANSCRIPTS) {}

  /** Speech began at `now`: earlier results are dropped, and the first partial is due a second in. */
  speechStarted(now: number): void {
    this.ticket += 1;
    this.pending = null;
    this.lastAt = now;
    this.stopped = false;
  }

  /** Whether a partial should be transcribed now: speech goes on, none is running, and it is time. */
  due(now: number): boolean {
    return !this.stopped && this.pending === null && now - this.lastAt >= this.options.everyMs;
  }

  /** A partial transcription starts at `now`; pass the returned ticket to `settle`. */
  begin(now: number): number {
    this.ticket += 1;
    this.pending = this.ticket;
    this.lastAt = now;
    return this.ticket;
  }

  /** The words to show for the partial with `ticket`, or null when it is stale or said nothing. */
  settle(ticket: number, text: string | null): string | null {
    if (this.pending === ticket) this.pending = null;
    if (this.stopped || ticket !== this.ticket) return null;
    const words = text?.trim();
    return words ? words : null;
  }

  /** The request ended (or the speaker paused): no more partials, and none in flight is shown. */
  stop(): void {
    this.stopped = true;
    this.ticket += 1;
    this.pending = null;
  }
}
