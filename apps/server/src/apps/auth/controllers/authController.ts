import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { AccountService } from '../service/accountService.js';
import type { AuthService } from '../service/authService.js';
import type { DeleteAccountBody, UpdateProfileBody } from '../validations/index.js';

export function createAuthController(service: AuthService, account: AccountService): Record<'me' | 'update' | 'export' | 'remove', RequestHandler> {
  return {
    me: async (req, res) => { res.json(await service.me(currentUser(req))); },
    update: async (req, res) => {
      const { body } = getValidated<unknown, unknown, UpdateProfileBody>(req);
      res.json(await service.rename(currentUser(req), body.displayName));
    },
    export: async (req, res) => {
      res.setHeader('Content-Disposition', 'attachment; filename="flexcrew-export.json"');
      res.json(await account.export(currentUser(req)));
    },
    remove: async (req, res) => {
      const { body } = getValidated<unknown, unknown, DeleteAccountBody>(req);
      await account.delete(currentUser(req), body.confirmEmail);
      res.status(204).end();
    },
  };
}
