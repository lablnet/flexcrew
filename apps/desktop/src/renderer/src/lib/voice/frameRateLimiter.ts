/**
 * Sliding-window limiter for live vision frames sent to realtime models.
 * Bounds token/bandwidth cost even when the shared screen changes constantly.
 */
export class FrameRateLimiter {
  private readonly sentAt: number[] = [];

  constructor(
    private readonly maxFrames: number,
    private readonly windowMs = 60_000
  ) {
    if (!Number.isInteger(maxFrames) || maxFrames < 1) throw new RangeError('maxFrames must be a positive integer.');
    if (!(windowMs > 0)) throw new RangeError('windowMs must be positive.');
  }

  /** Record a send at `nowMs` and return true when it fits in the window; false means drop the frame. */
  tryAcquire(nowMs: number): boolean {
    while (this.sentAt.length > 0 && nowMs - this.sentAt[0]! >= this.windowMs) this.sentAt.shift();
    if (this.sentAt.length >= this.maxFrames) return false;
    this.sentAt.push(nowMs);
    return true;
  }

  reset(): void {
    this.sentAt.length = 0;
  }
}
