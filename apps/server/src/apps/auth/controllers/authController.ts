import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { AuthService } from '../service/authService.js';
import type { UpdateProfileBody } from '../validations/index.js';

export function createAuthController(service: AuthService): Record<'me' | 'update', RequestHandler> {
  return {
    me: async (req, res) => { res.json(await service.me(currentUser(req))); },
    update: async (req, res) => {
      const { body } = getValidated<unknown, unknown, UpdateProfileBody>(req);
      res.json(await service.rename(currentUser(req), body.displayName));
    },
  };
}
