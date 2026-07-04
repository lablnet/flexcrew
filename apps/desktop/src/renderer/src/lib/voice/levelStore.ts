/** Immutable snapshot of live call audio levels (0..1). */
export interface CallLevels {
  readonly input: number;
  readonly output: number;
}

/**
 * Tiny external store for high-frequency audio levels (mic ~20 Hz, remote meter ~60 Hz).
 *
 * Levels deliberately live outside React state: only the meter/orb components subscribe
 * (via `useSyncExternalStore`), so level ticks never re-render the call controller or App.
 */
export interface LevelStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => CallLevels;
  setInput: (level: number) => void;
  setOutput: (level: number) => void;
  reset: () => void;
}

const ZERO: CallLevels = Object.freeze({ input: 0, output: 0 });

/** Clamp to 0..1 and quantize so sub-perceptual jitter does not notify subscribers. */
export function normalizeLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0;
  if (level >= 1) return 1;
  return Math.round(level * 100) / 100;
}

export function createLevelStore(): LevelStore {
  let snapshot: CallLevels = ZERO;
  const listeners = new Set<() => void>();

  const commit = (next: CallLevels) => {
    if (next.input === snapshot.input && next.output === snapshot.output) return;
    snapshot = next;
    for (const listener of listeners) listener();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    setInput: (level) => commit({ input: normalizeLevel(level), output: snapshot.output }),
    setOutput: (level) => commit({ input: snapshot.input, output: normalizeLevel(level) }),
    reset: () => commit(ZERO),
  };
}
