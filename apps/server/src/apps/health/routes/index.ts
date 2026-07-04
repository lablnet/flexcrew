import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { createHealthController } from '../controllers/healthController.js';
import { HealthService } from '../service/healthService.js';

/** Public (unauthenticated) probes, mounted at `/health`. */
export function createHealthRouter(container: Container): Router {
  const controller = createHealthController(
    new HealthService(container.readinessChecks, container.env.APP_VERSION),
  );

  const router = Router();
  router.get('/', controller.live);
  router.get('/ready', controller.ready);
  return router;
}
