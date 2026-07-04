import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createAuthController } from '../controllers/authController.js';
import { AccountService } from '../service/accountService.js';
import { AuthService } from '../service/authService.js';
import { deleteAccountBody, updateProfileBody } from '../validations/index.js';

/** Sign-up, sign-in and password reset are handled by Supabase Auth in the client; the API only needs the profile. */
export function createAuthRouter(container: Container): Router {
  const controller = createAuthController(new AuthService(container.db), new AccountService(container.db, container.workspaceFs, container.identityAdmin));
  const router = Router();
  router.get('/me', controller.me);
  router.patch('/me', validateZod({ body: updateProfileBody }), controller.update);
  router.get('/me/export', controller.export);
  router.post('/me/delete', validateZod({ body: deleteAccountBody }), controller.remove);
  return router;
}
