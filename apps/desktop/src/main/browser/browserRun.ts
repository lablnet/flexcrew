import { randomUUID } from 'node:crypto';
import { desktopSettings } from '../settings/settingsService.js';
import { DataHubOperationError } from '@flexcrew/core/services/datahub/operationErrors.js';

/** Read a bounded duration; reject invalid configuration instead of accidentally disabling timeouts. */
export function browserDuration(key: string, fallback: number): number {
  const value = desktopSettings.runtimeValue(key);
  if (value === undefined || value === '') return fallback;
  const milliseconds = Number(value);
  if (!Number.isInteger(milliseconds) || milliseconds < 100 || milliseconds > 3_600_000)
    throw new Error(`FLEXCREW_${key} must be an integer between 100 and 3600000 milliseconds.`);
  return milliseconds;
}

/** Supervise one serialized operation; human login time is excluded from its execution budget. */
export class BrowserRun {
  readonly id = randomUUID();
  readonly startedAt = Date.now();
  readonly controller = new AbortController();
  private deadline: number;
  private suspendedAt?: number;
  private reason?: DataHubOperationError;
  private timer?: ReturnType<typeof setTimeout>;

  /** Start a bounded execution budget and retain a native stop callback. */
  constructor(
    private readonly stop: () => void,
    readonly timeoutMs = browserDuration('DATAHUB_RUN_TIMEOUT_MS', 180_000)
  ) {
    this.deadline = this.startedAt + timeoutMs;
    this.arm();
  }

  /** Schedule a deadline independently of slow browser operations. */
  private arm(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.cancel('TIMEOUT'), Math.max(1, this.deadline - Date.now()));
  }

  /** Suspend only the run deadline while waiting for the human handoff. */
  suspend(): void {
    if (this.suspendedAt !== undefined) return;
    this.suspendedAt = Date.now();
    clearTimeout(this.timer);
  }

  /** Restore the unused execution budget after an explicitly completed handoff. */
  resume(): void {
    if (this.suspendedAt === undefined) return;
    this.deadline += Date.now() - this.suspendedAt;
    this.suspendedAt = undefined;
    this.arm();
  }

  /** Interrupt cooperatively and stop native navigation immediately. */
  cancel(code: 'CANCELLED' | 'TIMEOUT' = 'CANCELLED'): void {
    if (this.reason) return;
    this.reason = new DataHubOperationError(
      code,
      code === 'TIMEOUT'
        ? 'Browser run timed out. Retry the run or repair the template after checking the page.'
        : 'Browser run cancelled or interrupted. Wait for a new user request before retrying.'
    );
    this.controller.abort(this.reason);
    clearTimeout(this.timer);
    this.stop();
  }

  /** Reject stopped or expired work before every page action and persistence boundary. */
  check(): void {
    if (this.reason) throw this.reason;
    if (this.suspendedAt === undefined && Date.now() >= this.deadline) {
      this.cancel('TIMEOUT');
      throw this.reason;
    }
  }

  /** Include a stable identity and timing in browser progress updates. */
  timing() {
    return {
      id: this.id,
      startedAt: this.startedAt,
      deadlineAt: this.suspendedAt === undefined ? this.deadline : undefined,
    };
  }

  /** Remove timers after success, cancellation, or a failed operation. */
  dispose(): void {
    clearTimeout(this.timer);
  }
}
