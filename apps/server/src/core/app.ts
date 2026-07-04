import compression from 'compression';
import cors from 'cors';
import express, { type Application } from 'express';
import helmet from 'helmet';
import { createHealthRouter } from '../apps/health/routes/index.js';
import type { Container } from './container.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';

/**
 * Builds the Express app without listening, so tests can drive it with supertest.
 * Middleware order matters: context → security → parsing → routes → 404 → errors.
 */
export function createApp(container: Container): Application {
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
  app.use(express.json({ limit: '1mb' }));

  app.use('/health', createHealthRouter(container));
  // Feature routers mount under `/api` here as apps are added (auth, chats, runs, ...).

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
