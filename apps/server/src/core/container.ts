import type { Env } from './config/env.js';
import type { ReadinessCheck } from './ports/readiness.js';
import { createLogger, type Logger } from '../lib/logger/index.js';

/**
 * Everything the app needs, built once at startup. This is the composition root:
 * the only place that picks concrete adapters, so feature code depends on ports
 * and tests can pass a container with fakes.
 */
export interface Container {
  readonly env: Env;
  readonly logger: Logger;
  readonly readinessChecks: readonly ReadinessCheck[];
  /** Releases pools/sockets on shutdown. */
  dispose(): Promise<void>;
}

export function createContainer(env: Env, overrides: Partial<Omit<Container, 'env'>> = {}): Container {
  return {
    env,
    logger: overrides.logger ?? createLogger(env),
    // Phase 2 registers the Postgres check (and its pool disposer) here.
    readinessChecks: overrides.readinessChecks ?? [],
    dispose: overrides.dispose ?? (async () => {}),
  };
}
