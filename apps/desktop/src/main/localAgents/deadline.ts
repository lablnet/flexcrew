/**
 * When a local CLI turn (Claude Code, Codex, …) is given up on.
 *
 * A fixed three-minute budget used to stop real work midway: an in-depth project review was cut
 * off while Claude Code was still reading files. Now the turn ends only when the CLI goes quiet:
 * no output and no FlexCrew tool call for `IDLE_TIME_MS`. A ceiling still ends a turn that never
 * finishes, and the time the user spends answering an approval or question never counts.
 */
export const IDLE_TIME_MS = 5 * 60_000;
export const MAX_TURN_MS = 60 * 60_000;
const RESPONSE_TIME_MS = 10 * 60_000;
export const CLI_TOOL_TIMEOUT_MS = 15 * 60_000;

export type DeadlineReason = 'idle' | 'ceiling' | 'waiting';

export interface DeadlineClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: DeadlineClock = {
  now: () => performance.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Starts the watchdog for one CLI turn.
 * - `touch()` on every sign of work (output from the CLI, a tool call) restarts the idle timer.
 * - `setWaiting(true)` while the user is asked something: only the response limit runs then.
 * - The ceiling counts working time from the start; waiting for the user is left out.
 */
export function startCliDeadline(
  onTimeout: (reason: DeadlineReason) => void,
  limits: { idleMs?: number; maxMs?: number } = {},
  clock: DeadlineClock = systemClock,
) {
  const idleMs = limits.idleMs ?? IDLE_TIME_MS;
  const maxMs = limits.maxMs ?? MAX_TURN_MS;
  let workedMs = 0;
  let workingSince = clock.now();
  let waiting = false;
  let busy = false;
  let stopped = false;
  let idleTimer: unknown;
  let ceilingTimer: unknown;
  let waitTimer: unknown;

  const expire = (reason: DeadlineReason) => {
    if (stopped) return;
    stopped = true;
    clear();
    onTimeout(reason);
  };
  const clear = () => {
    clock.clearTimeout(idleTimer);
    clock.clearTimeout(ceilingTimer);
    clock.clearTimeout(waitTimer);
  };
  const armWorking = () => {
    workingSince = clock.now();
    if (!busy) idleTimer = clock.setTimeout(() => expire('idle'), idleMs);
    ceilingTimer = clock.setTimeout(() => expire('ceiling'), Math.max(0, maxMs - workedMs));
  };
  armWorking();

  return {
    /** The CLI did something: the idle timer starts again. */
    touch() {
      if (stopped || waiting || busy) return;
      clock.clearTimeout(idleTimer);
      idleTimer = clock.setTimeout(() => expire('idle'), idleMs);
    },
    /**
     * A FlexCrew tool the CLI called is running (tests can take many minutes with no CLI output):
     * the idle timer pauses until it returns. The ceiling keeps counting.
     */
    setBusy(next: boolean) {
      if (stopped || next === busy) return;
      busy = next;
      clock.clearTimeout(idleTimer);
      if (!busy && !waiting) idleTimer = clock.setTimeout(() => expire('idle'), idleMs);
    },
    setWaiting(next: boolean) {
      if (stopped || next === waiting) return;
      waiting = next;
      if (waiting) {
        workedMs += clock.now() - workingSince;
        clock.clearTimeout(idleTimer);
        clock.clearTimeout(ceilingTimer);
        waitTimer = clock.setTimeout(() => expire('waiting'), RESPONSE_TIME_MS);
      } else {
        clock.clearTimeout(waitTimer);
        armWorking();
      }
    },
    dispose() {
      stopped = true;
      clear();
    },
  };
}

/** What the user is told when a CLI turn is given up on. */
export function deadlineMessage(agentName: string, reason: DeadlineReason): string {
  if (reason === 'waiting') return 'The turn ended after waiting ten minutes for your response.';
  if (reason === 'ceiling') return `${agentName} was still working after an hour, so the turn was stopped. Send "continue" to pick up from here.`;
  return `${agentName} stopped responding for five minutes, so the turn was stopped. Send "continue" to try again.`;
}
