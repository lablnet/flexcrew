import { Router } from 'express';
import express from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { bearerToken, currentUser } from '../../../core/middleware/requireAuth.js';
import { rateLimit } from '../../../core/middleware/rateLimit.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import type { DesktopAuthService } from '../service/desktopAuthService.js';

const authorizeBody = z.object({ challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid challenge') });
const exchangeBody = z.object({ code: z.string().min(20).max(100), verifier: z.string().min(20).max(200), deviceName: z.string().trim().min(1).max(100).default('FlexCrew Desktop') });
const sessionParams = z.object({ id: z.uuid() });

/** Public: the app has no session yet. Throttled by IP and given its own tiny body limit. */
export function createDesktopExchangeRouter(service: DesktopAuthService): Router {
  const router = Router();
  router.post('/token', rateLimit({ windowMs: 60_000, max: 20, key: (req) => req.ip ?? 'unknown' }), express.json({ limit: '4kb' }), validateZod({ body: exchangeBody }), async (req, res, next) => {
    try {
      const { body } = getValidated<unknown, unknown, z.infer<typeof exchangeBody>>(req);
      res.json(await service.exchange(body.code, body.verifier, body.deviceName));
    } catch (error) { next(error); }
  });
  return router;
}

/** Behind `requireAuth`. Only a full web session may mint a code; a desktop token cannot create more desktop tokens. */
export function createDesktopAuthRouter(_container: Container, service: DesktopAuthService): Router {
  const router = Router();
  router.post('/authorize', validateZod({ body: authorizeBody }), async (req, res, next) => {
    try {
      const user = currentUser(req);
      if (user.via === 'desktop') throw ApiError.forbidden('Sign in on the web to connect another device.');
      const { body } = getValidated<unknown, unknown, z.infer<typeof authorizeBody>>(req);
      res.status(201).json(await service.authorize(user.id, body.challenge));
    } catch (error) { next(error); }
  });
  router.get('/sessions', async (req, res, next) => { try { res.json({ sessions: await service.list(currentUser(req).id) }); } catch (e) { next(e); } });
  router.delete('/sessions/:id', validateZod({ params: sessionParams }), async (req, res, next) => {
    try { await service.revoke(currentUser(req).id, String(req.params.id)); res.status(204).end(); } catch (e) { next(e); }
  });
  router.post('/logout', async (req, res, next) => {
    try { const token = bearerToken(req.get('authorization')); if (token) await service.revokeToken(token); res.status(204).end(); } catch (e) { next(e); }
  });
  return router;
}
