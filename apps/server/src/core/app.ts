import { ApiError } from './errors/ApiError.js';
import compression from 'compression';
import cors from 'cors';
import express, { Router, type Application } from 'express';
import helmet from 'helmet';
import { createAttachmentRouter } from '../apps/attachments/routes/index.js';
import { createAuthRouter } from '../apps/auth/routes/index.js';
import { createChatRouter } from '../apps/chats/routes/index.js';
import { createConnectorRouter } from '../apps/connectors/routes/index.js';
import { createDatasetRouter } from '../apps/datasets/routes/index.js';
import { createDesignRouter } from '../apps/designs/routes/index.js';
import { createDiagramRouter } from '../apps/diagrams/routes/index.js';
import { createFinanceRouter } from '../apps/finance/routes/index.js';
import { createHealthRouter } from '../apps/health/routes/index.js';
import { createMemoryRouter } from '../apps/memories/routes/index.js';
import { createPreferencesRouter } from '../apps/preferences/routes/index.js';
import { createProjectRouter } from '../apps/projects/routes/index.js';
import { createProviderKeyRouter } from '../apps/provider-keys/routes/index.js';
import { createQuickRouter } from '../apps/quick/routes/index.js';
import { createRunsModule } from '../apps/runs/routes/index.js';
import { createScheduleRouter } from '../apps/schedules/routes/index.js';
import { ScheduleSupervisor } from '../apps/schedules/service/scheduleSupervisor.js';
import { createSkillRouter } from '../apps/skills/routes/index.js';
import { createVoiceRouter } from '../apps/voice/routes/index.js';
import { createWorkspaceRouter, createWorkspaceService } from '../apps/workspaces/routes/index.js';
import type { Container } from './container.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { TemplateSupervisor } from '../apps/datasets/service/templateRunner.js';
import { createIntegrationsRouter } from '../apps/integrations/routes/index.js';
import { createDesktopAuthRouter, createDesktopExchangeRouter } from '../apps/desktop-auth/routes/index.js';
import { DesktopAuthService } from '../apps/desktop-auth/service/desktopAuthService.js';
import { desktopMayReach } from '../apps/desktop-auth/service/desktopAuthPolicy.js';
import { createSyncRouter } from '../apps/sync/routes/index.js';
import { createSharedRouter } from '../apps/chats/routes/sharedRouter.js';
import { PostgresRateStore } from './middleware/postgresRateStore.js';
import { rateLimit } from './middleware/rateLimit.js';
import { requireAuth } from './middleware/requireAuth.js';

export interface CreatedApp {
  app: Application;
  /** Call on shutdown to stop in-flight agent runs. */
  shutdown(): Promise<void>;
  /** Background duties for runs (heartbeats, cancel polling, stale sweeps). Exposed so tests can drive them. */
  supervisor: { tick(now?: number): Promise<void> };
}

/**
 * Builds the Express app without listening, so tests can drive it with supertest.
 * Middleware order matters: context → security → parsing → routes → 404 → errors.
 */
export function createApplication(container: Container): CreatedApp {
  const { env, logger } = container;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestContext(logger));
  app.use(helmet());
  app.use(
    cors({
      // Requests without an Origin header (curl, server-to-server, same-origin) are not subject to CORS.
      origin: (origin, callback) => callback(null, !origin || env.ALLOWED_ORIGINS.includes(origin)),
      credentials: true,
    }),
  );
  app.use(
    compression({
      // Compressing an event stream buffers it and breaks live streaming.
      filter: (req, res) =>
        !String(res.getHeader('Content-Type') ?? '').includes('text/event-stream') && compression.filter(req, res),
    }),
  );
  app.use('/health', createHealthRouter(container));

  const rateStore = env.RATE_LIMIT_STORE === 'postgres' ? new PostgresRateStore(container.db) : undefined;
  const shared = (scope: string) => (rateStore ? { store: rateStore, scope } : {});
  const workspaceService = createWorkspaceService(container);
  const runs = createRunsModule(container, workspaceService);
  app.use('/api/shared', createSharedRouter(container));
  const desktopAuth = new DesktopAuthService(container.db);
  app.use('/api/desktop-auth', createDesktopExchangeRouter(desktopAuth));
  const api = Router();
  // Keyed by IP and placed before token verification, so floods of bad or missing tokens are throttled too.
  api.use(rateLimit({ windowMs: 60_000, max: env.PRE_AUTH_RATE_LIMIT_PER_MINUTE, key: (req) => req.ip ?? 'unknown', ...shared('pre-auth') }));
  api.use(requireAuth(container.tokenVerifier));
  // A desktop token is for sync only; it cannot reach keys, workspaces or anything else.
  api.use((req, _res, next) => (req.user?.via === 'desktop' && !desktopMayReach(req.path) ? next(ApiError.forbidden('This device token cannot use that feature.')) : next()));
  api.use(rateLimit({ windowMs: 60_000, max: env.API_RATE_LIMIT_PER_MINUTE, ...shared('api') }));
  // Bodies are parsed only for authenticated callers, so anonymous clients cannot make the server buffer large payloads.
  // Only the two routes that carry file contents get a large limit (JSON strings need headroom over the per-file cap);
  // everything else is capped at JSON_BODY_LIMIT_BYTES. The first parser to run claims the body, so order matters.
  const fileBodyLimit = Math.ceil(Math.max(env.WORKSPACE_MAX_FILE_BYTES, env.ATTACHMENT_MAX_BYTES) * 1.5) + 1024;
  api.put('/workspaces/:id/file', express.json({ limit: fileBodyLimit }));
  api.post('/attachments', express.json({ limit: fileBodyLimit }));
  api.post('/voice/transcribe', express.json({ limit: fileBodyLimit }));
  api.use(express.json({ limit: env.JSON_BODY_LIMIT_BYTES }));
  api.use('/auth', createAuthRouter(container));
  api.use('/provider-keys', createProviderKeyRouter(container));
  api.use('/attachments', createAttachmentRouter(container));
  api.use('/chats', createChatRouter(container));
  api.use('/workspaces', createWorkspaceRouter(container, workspaceService));
  api.use('/diagrams', createDiagramRouter(container));
  api.use('/designs', createDesignRouter(container));
  api.use('/datasets', createDatasetRouter(container));
  api.use('/finance', createFinanceRouter(container));
  api.use('/schedules', createScheduleRouter(container));
  api.use('/integrations', createIntegrationsRouter(container));
  api.use('/sync', createSyncRouter(container));
  api.use('/desktop-auth', createDesktopAuthRouter(container, desktopAuth));
  api.use('/connectors', createConnectorRouter(container));
  api.use('/skills', createSkillRouter(container));
  api.use('/voice', createVoiceRouter(container));
  api.use('/memories', createMemoryRouter(container));
  api.use('/preferences', createPreferencesRouter(container));
  api.use('/projects', createProjectRouter(container));
  api.use('/quick', createQuickRouter(container));
  api.use(runs.router);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  const scheduleSupervisor = new ScheduleSupervisor(container);
  runs.supervisor.start();
  scheduleSupervisor.start();
  runs.wakeups.start();
  const templateSupervisor = new TemplateSupervisor(container);
  templateSupervisor.start();
  return { app, supervisor: runs.supervisor, shutdown: async () => {
      scheduleSupervisor.stop();
      runs.wakeups.stop();
      templateSupervisor.stop();
      runs.supervisor.stop();
      runs.manager.abortAll();
      // Aborted runs still save their partial reply and status; wait for that before the database closes.
      await runs.manager.drain(8_000);
    },
  };
}

/** Convenience for tests and scripts that only need the Express app. */
export function createApp(container: Container): Application {
  return createApplication(container).app;
}
