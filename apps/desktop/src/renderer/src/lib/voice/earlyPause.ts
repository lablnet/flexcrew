/**
 * When to transcribe a spoken request early: once the speaker has been quiet for a short pause,
 * what was said so far can be transcribed at once, while the voice detector still waits out its
 * longer silence before it closes the request. If they talk again, the early transcript is
 * dropped and the whole request is transcribed as before (the reference's early STT).
 *
 * Talking again is judged more strictly than speech is found: any sound above the room's quiet
 * level counts (the caller passes it, from its voice detector), so a quiet last word ("... and
 * close it") is never cut off. Pure.
 */

export const EARLY_PAUSE = {
  /** Quiet this long after speech starts an early transcription. */
  pauseMs: 250,
  /** A level (0 to 1) at or above this is the speaker going on, when the caller gives none. */
  quietLevel: 0.03,
} as const;

export type EarlyPauseEvent = 'none' | 'start' | 'resumed';

export class EarlyPause {
  private heard = false;
  private quietSince: number | null = null;
  private started = false;

  constructor(private readonly options: { pauseMs: number; quietLevel: number } = EARLY_PAUSE) {}

  /**
   * One chunk of the request: `start` the first time a long enough pause follows speech,
   * `resumed` when sound comes back after an early start, else `none`.
   */
  feed(level: number, nowMs: number, quietBelow: number = this.options.quietLevel): EarlyPauseEvent {
    if (level >= quietBelow) {
      this.heard = true;
      this.quietSince = null;
      if (!this.started) return 'none';
      this.started = false;
      return 'resumed';
    }
    if (!this.heard || this.started) return 'none';
    this.quietSince ??= nowMs;
    if (nowMs - this.quietSince < this.options.pauseMs) return 'none';
    this.started = true;
    return 'start';
  }

  reset(): void {
    this.heard = false;
    this.quietSince = null;
    this.started = false;
  }
}
