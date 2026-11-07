import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { PostgresRateStore } from '../../../core/middleware/postgresRateStore.js';
import { rateLimit } from '../../../core/middleware/rateLimit.js';
import { ShareService } from '../service/shareService.js';
import { ChatService } from '../service/chatService.js';

/** Anonymous, read-only view of a shared chat. Mounted before authentication, with its own per-IP limit. */
export function createSharedRouter(container: Container): Router {
  const shares = new ShareService(container.db, new ChatService(container.db));
  const router = Router();
  router.use(rateLimit({ windowMs: 60_000, max: 60, key: (req) => req.ip ?? 'unknown', ...(container.env.RATE_LIMIT_STORE === 'postgres' ? { store: new PostgresRateStore(container.db), scope: 'shared-chat' } : {}) }));
  router.get('/:token', async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await shares.read(String(req.params.token)));
    } catch (error) { next(error); }
  });
  return router;
}
