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
  /** The running turn's chat left the screen; if it ends before it is seen again, its end time is unknown. */
  away: boolean;
  /** How long the last finished turn took, or null when none has finished (or it ended unseen). */
  lastDurationMs: number | null;
}

export const IDLE_CLOCK: TurnClock = { startedAt: null, away: false, lastDurationMs: null };

/**
 * The clock after `processing` is observed at time `now`. A turn starts the first time
 * processing is seen and ends the first time it is seen false again, so re-renders and
 * remounts never restart a running turn. A turn that finished while its chat was off screen
 * gets no duration rather than one that includes the time away. Only leaving the chat counts:
 * a window in the background (whose timers the browser slows down) keeps exact times.
 */
export function nextClock(clock: TurnClock, processing: boolean, now: number): TurnClock {
  if (processing) {
    if (clock.startedAt === null) return { startedAt: now, away: false, lastDurationMs: clock.lastDurationMs };
    return clock.away ? { ...clock, away: false } : clock;
  }
  if (clock.startedAt === null) return clock;
  return { startedAt: null, away: false, lastDurationMs: clock.away ? null : Math.max(0, now - clock.startedAt) };
}

/** The clock once its chat is no longer on screen. */
export function leaveClock(clock: TurnClock): TurnClock {
  return clock.startedAt === null || clock.away ? clock : { ...clock, away: true };
}

/** Text for the line under the transcript, or null when nothing should be shown. */
export function turnTimerText(clock: TurnClock, now: number): { running: boolean; text: string } | null {
  if (clock.startedAt !== null) return { running: true, text: formatElapsed(now - clock.startedAt) };
  if (clock.lastDurationMs !== null && clock.lastDurationMs >= MIN_SHOWN_DURATION_MS) return { running: false, text: `Took ${formatElapsed(clock.lastDurationMs)}` };
  return null;
}
