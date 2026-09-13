/**
 * How long the agent has been working on a turn, shown while it runs ("Working… 1m 12s") and
 * kept briefly afterwards ("Took 1m 12s"). Pure rules; the React binding is `useTurnTimer`.
 */

/** Turns shorter than this finish too quickly for a "Took…" line to be useful. */
export const MIN_SHOWN_DURATION_MS = 1000;

/** "8s", "1m 05s", "1h 02m": whole seconds under an hour, whole minutes after. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export interface TurnClock {
  /** When the running turn started (epoch ms), or null while idle. */
  startedAt: number | null;
  /** When a running turn was last observed; a turn that ended unseen has no exact duration. */
  seenAt: number | null;
  /** How long the last finished turn took, or null when none has finished (or it ended unseen). */
  lastDurationMs: number | null;
}

export const IDLE_CLOCK: TurnClock = { startedAt: null, seenAt: null, lastDurationMs: null };

/**
 * Longest gap between two observations of a running turn that still counts as watching it.
 * The view ticks every second; a larger gap means the user was looking at another chat.
 */
export const UNSEEN_GAP_MS = 5000;

/**
 * The clock after `processing` is observed at time `now`. A turn starts the first time
 * processing is seen and ends the first time it is seen false again, so re-renders and
 * remounts never restart a running turn. A turn that finished while its chat was not on
 * screen gets no duration rather than one that includes the time away.
 */
export function nextClock(clock: TurnClock, processing: boolean, now: number): TurnClock {
  if (processing) {
    if (clock.startedAt === null) return { startedAt: now, seenAt: now, lastDurationMs: clock.lastDurationMs };
    return clock.seenAt === now ? clock : { ...clock, seenAt: now };
  }
  if (clock.startedAt === null) return clock;
  const watched = clock.seenAt !== null && now - clock.seenAt <= UNSEEN_GAP_MS;
  return { startedAt: null, seenAt: null, lastDurationMs: watched ? Math.max(0, now - clock.startedAt) : null };
}

/** Text for the line under the transcript, or null when nothing should be shown. */
export function turnTimerText(clock: TurnClock, now: number): { running: boolean; text: string } | null {
  if (clock.startedAt !== null) return { running: true, text: formatElapsed(now - clock.startedAt) };
  if (clock.lastDurationMs !== null && clock.lastDurationMs >= MIN_SHOWN_DURATION_MS) return { running: false, text: `Took ${formatElapsed(clock.lastDurationMs)}` };
  return null;
}
