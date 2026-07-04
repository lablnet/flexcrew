import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createProviderKeyController } from '../controllers/providerKeyController.js';
import { ProviderKeyService } from '../service/providerKeyService.js';
import { providerParams, saveKeyBody } from '../validations/index.js';

export function createProviderKeyRouter(container: Container, service = new ProviderKeyService(container.db, container.secretBox)): Router {
  const controller = createProviderKeyController(service);
  const router = Router();
  router.get('/', controller.list);
  router.put('/:provider', validateZod({ params: providerParams, body: saveKeyBody }), controller.save);
  router.delete('/:provider', validateZod({ params: providerParams }), controller.remove);
  return router;
}
