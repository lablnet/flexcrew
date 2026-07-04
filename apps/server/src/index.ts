import 'dotenv/config';
import { createApplication } from './core/app.js';
import { loadEnv } from './core/config/env.js';
import { createContainer } from './core/container.js';

/** Time given to in-flight requests (including SSE streams) to finish after SIGTERM. */
const SHUTDOWN_GRACE_MS = 15_000;

async function main(): Promise<void> {
  const env = loadEnv();
  const container = createContainer(env);
  const { logger } = container;

  const { app, shutdown: stopRuns } = createApplication(container);
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV, version: env.APP_VERSION }, 'server.listening');
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'server.shutting_down');

    // Hard stop if connections refuse to drain, so the orchestrator never waits forever.
    const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS);
    forceExit.unref();

    void stopRuns().finally(() => {
      server.close(async () => {
        await container.dispose();
        process.exit(0);
      });
      server.closeIdleConnections();
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  // Logger may not exist yet (bad env), so write directly.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
