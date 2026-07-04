import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { ChatService } from '../../chats/service/chatService.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { createWorkspaceService } from '../../workspaces/routes/index.js';
import { createRunController } from '../controllers/runController.js';
import { RunManager } from '../service/runManager.js';
import { RunService } from '../service/runService.js';
import { chatParams, eventsQuery, runParams, startRunBody } from '../validations/index.js';

export interface RunsModule {
  /** Mounted at `/api`: `POST /chats/:chatId/runs`, `GET /runs/:runId/events`, `POST /runs/:runId/cancel`. */
  router: Router;
  manager: RunManager;
}

export function createRunsModule(container: Container): RunsModule {
  const manager = new RunManager(container.env.RUN_MAX_CONCURRENT_PER_USER);
  const service = new RunService({
    db: container.db,
    chats: new ChatService(container.db),
    keys: new ProviderKeyService(container.db, container.secretBox),
    workspaces: createWorkspaceService(container),
    models: container.modelFactory,
    sandbox: container.sandbox,
    manager,
    logger: container.logger,
    maxSteps: container.env.RUN_MAX_STEPS,
  });
  const c = createRunController(service, manager);

  const router = Router();
  router.post('/chats/:chatId/runs', validateZod({ params: chatParams, body: startRunBody }), c.start);
  router.get('/chats/:chatId/runs/active', validateZod({ params: chatParams }), c.active);
  router.get('/runs/:runId/events', validateZod({ params: runParams, query: eventsQuery }), c.events);
  router.post('/runs/:runId/cancel', validateZod({ params: runParams }), c.cancel);
  return { router, manager };
}
