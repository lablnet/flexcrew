export interface DebouncedSaverOptions<T> {
  /** Persists one value. Calls never overlap: the next one starts after the previous settled. */
  save: (value: T) => Promise<void>;
  onError?: (error: unknown) => void;
  delayMs: number;
}

export interface DebouncedSaver<T> {
  /** Replaces the pending value and restarts the delay. A different `key` first flushes the pending value. */
  schedule: (value: T, key?: string) => void;
  /** Saves the pending value now and resolves when every queued save has settled. */
  flush: () => Promise<void>;
  /** Flushes and stops accepting new values. */
  dispose: () => Promise<void>;
}

/**
 * Debounces saves and runs them one at a time, so a create still in flight is finished
 * (and its id known to `save`) before the next edit is written.
 */
export function createDebouncedSaver<T>({ save, onError, delayMs }: DebouncedSaverOptions<T>): DebouncedSaver<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T; key?: string } | null = null;
  let queue: Promise<void> = Promise.resolve();
  let disposed = false;

  const enqueue = (value: T) => {
    queue = queue.then(() => save(value)).catch((e) => { onError?.(e); });
  };

  const flush = (): Promise<void> => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (pending) { enqueue(pending.value); pending = null; }
    return queue;
  };

  return {
    schedule(value, key) {
      if (disposed) return;
      if (pending && pending.key !== key) void flush();
      pending = { value, key };
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void flush(); }, delayMs);
    },
    flush,
    dispose() {
      const done = flush();
      disposed = true;
      return done;
    },
  };
}
