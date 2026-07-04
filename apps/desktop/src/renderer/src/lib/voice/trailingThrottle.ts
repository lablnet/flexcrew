/** Timer functions injected so throttling is deterministic under test. */
export interface ThrottleClock {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

const defaultClock: ThrottleClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface PatchThrottle<T extends object> {
  /** Queue a patch. Sent immediately when the interval has elapsed, otherwise merged into a trailing send. */
  push: (patch: T) => void;
  /** Merge `patch` with anything pending and send it right now (e.g. call end). */
  flush: (patch?: T) => void;
  /** Drop any pending trailing send without sending it. */
  cancel: () => void;
}

/**
 * Leading + trailing throttle for partial state patches (presence updates).
 *
 * Patches pushed inside the interval are shallow-merged so no key is lost, and the merged
 * result is always delivered once the interval ends — the last value is never dropped,
 * regardless of which call phase produced it.
 */
export function createPatchThrottle<T extends object>(
  intervalMs: number,
  send: (patch: T) => void,
  clock: ThrottleClock = defaultClock
): PatchThrottle<T> {
  if (!(intervalMs > 0)) throw new RangeError('intervalMs must be positive.');
  let lastSentAt = Number.NEGATIVE_INFINITY;
  let pending: T | null = null;
  let timer: unknown = null;

  const clearTimer = () => {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  };

  const deliver = () => {
    clearTimer();
    if (!pending) return;
    const patch = pending;
    pending = null;
    lastSentAt = clock.now();
    send(patch);
  };

  return {
    push(patch) {
      pending = pending ? { ...pending, ...patch } : { ...patch };
      const elapsed = clock.now() - lastSentAt;
      if (elapsed >= intervalMs) {
        deliver();
      } else if (timer === null) {
        timer = clock.setTimeout(deliver, intervalMs - elapsed);
      }
    },
    flush(patch) {
      if (patch) pending = pending ? { ...pending, ...patch } : { ...patch };
      deliver();
    },
    cancel() {
      clearTimer();
      pending = null;
    },
  };
}
