const WORK_TIME_MS = 3 * 60_000;
const RESPONSE_TIME_MS = 10 * 60_000;
export const CLI_TOOL_TIMEOUT_MS = 15 * 60_000;

type DeadlineReason = 'working' | 'waiting';

/** Keep the CLI's work budget separate from the time the user spends on a prompt. */
export function startCliDeadline(onTimeout: (reason: DeadlineReason) => void) {
  let remaining = WORK_TIME_MS;
  let started = performance.now();
  let waiting = false;
  let stopped = false;
  const expire = (reason: DeadlineReason) => {
    stopped = true;
    onTimeout(reason);
  };
  let timer = setTimeout(() => expire('working'), remaining);

  return {
    setWaiting(next: boolean) {
      if (stopped || next === waiting) return;
      clearTimeout(timer);
      waiting = next;
      if (waiting) {
        remaining = Math.max(0, remaining - (performance.now() - started));
        timer = setTimeout(() => expire('waiting'), RESPONSE_TIME_MS);
      } else {
        started = performance.now();
        timer = setTimeout(() => expire('working'), remaining);
      }
    },
    dispose() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
