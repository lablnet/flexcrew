import type { ReadinessCheck } from '../../../core/ports/readiness.js';

export interface LivenessReport {
  status: 'ok';
  version: string;
  uptimeSeconds: number;
}

export interface ReadinessReport {
  status: 'ok' | 'unavailable';
  checks: Record<string, 'ok' | 'failed'>;
}

/** A hung dependency must not hang the probe (load balancers give up after a few seconds). */
const CHECK_TIMEOUT_MS = 3_000;

function withTimeout(task: Promise<void>, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name} check timed out`)), CHECK_TIMEOUT_MS);
    task.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export class HealthService {
  constructor(
    private readonly checks: readonly ReadinessCheck[],
    private readonly version: string,
    private readonly now: () => number = Date.now,
    private readonly startedAt: number = now(),
  ) {}

  /** The process is up. Never touches dependencies, so a DB outage does not restart healthy containers. */
  liveness(): LivenessReport {
    return { status: 'ok', version: this.version, uptimeSeconds: Math.floor((this.now() - this.startedAt) / 1000) };
  }

  /** The process can serve traffic: every registered dependency answers. */
  async readiness(): Promise<ReadinessReport> {
    const results = await Promise.all(
      this.checks.map(async (check) => {
        try {
          await withTimeout(check.check(), check.name);
          return [check.name, 'ok'] as const;
        } catch {
          return [check.name, 'failed'] as const;
        }
      }),
    );
    const checks = Object.fromEntries(results);
    const healthy = results.every(([, state]) => state === 'ok');
    return { status: healthy ? 'ok' : 'unavailable', checks };
  }
}
