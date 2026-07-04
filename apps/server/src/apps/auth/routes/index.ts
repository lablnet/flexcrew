import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createAuthController } from '../controllers/authController.js';
import { AuthService } from '../service/authService.js';
import { updateProfileBody } from '../validations/index.js';

/** Sign-up, sign-in and password reset are handled by Supabase Auth in the client; the API only needs the profile. */
export function createAuthRouter(container: Container): Router {
  const controller = createAuthController(new AuthService(container.db));
  const router = Router();
  router.get('/me', controller.me);
  router.patch('/me', validateZod({ body: updateProfileBody }), controller.update);
  return router;
}
