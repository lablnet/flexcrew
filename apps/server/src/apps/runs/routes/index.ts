import { PostgresRateStore } from '../../../core/middleware/postgresRateStore.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { rateLimit } from '../../../core/middleware/rateLimit.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { ChatService } from '../../chats/service/chatService.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { createAttachmentService } from '../../attachments/routes/index.js';
import { createWorkspaceService } from '../../workspaces/routes/index.js';
import { createRunController } from '../controllers/runController.js';
import { RunEventPersister } from '../service/runPersistence.js';
import { RunManager } from '../service/runManager.js';
import { RunSupervisor } from '../service/runSupervisor.js';
import { RunService, type StartRunInput } from '../service/runService.js';
import { WAKE_PREFIX, WakeUpSupervisor } from '../service/wakeUps.js';
import { callSummaryBody, chatParams, compactBody, interactionBody, interactionParams, eventsQuery, runParams, selectVersionBody, startRunBody, steerBody } from '../validations/index.js';

export interface RunsModule {
  /** Mounted at `/api`: `POST /chats/:chatId/runs`, `GET /runs/:runId/events`, `POST /runs/:runId/cancel`. */
  router: Router;
  manager: RunManager;
  supervisor: RunSupervisor;
  wakeups: WakeUpSupervisor;
}

export function createRunsModule(container: Container, workspaceService = createWorkspaceService(container)): RunsModule {
  const manager = new RunManager(container.env.RUN_MAX_CONCURRENT_PER_USER);
  const chats = new ChatService(container.db);
  const attachmentService = createAttachmentService(container);
  const service = new RunService({
    db: container.db,
    chats,
    keys: new ProviderKeyService(container.db, container.secretBox),
    workspaces: workspaceService,
    attachments: attachmentService,
    models: container.modelFactory,
    sandbox: container.sandbox,
    secretBox: container.secretBox,
    allowPrivateHosts: container.env.ALLOW_PRIVATE_MODEL_HOSTS,
    manager,
    persister: new RunEventPersister(container.db, container.logger),
    maxConcurrentPerUser: container.env.RUN_MAX_CONCURRENT_PER_USER,
    dailyTokenLimit: container.env.DAILY_TOKEN_LIMIT,
    logger: container.logger,
    maxSteps: container.env.RUN_MAX_STEPS,
    maxHistoryChars: container.env.RUN_MAX_HISTORY_CHARS,
  });
  const c = createRunController(service, manager, chats);

  const router = Router();
  router.post('/chats/:chatId/runs', rateLimit({ windowMs: 60_000, max: container.env.RUN_START_RATE_LIMIT_PER_MINUTE, ...(container.env.RATE_LIMIT_STORE === 'postgres' ? { store: new PostgresRateStore(container.db), scope: 'run-start' } : {}) }), validateZod({ params: chatParams, body: startRunBody }), c.start);
  router.post('/chats/:chatId/versions', validateZod({ params: chatParams, body: selectVersionBody }), c.selectVersion);
  router.post('/chats/:chatId/compact', validateZod({ params: chatParams, body: compactBody }), c.compact);
  router.post('/chats/:chatId/call-summary', validateZod({ params: chatParams, body: callSummaryBody }), c.callSummary);
  router.get('/usage/today', async (req, res, next) => {
    try { res.json(await service.usage.today(currentUser(req).id)); } catch (error) { next(error); }
  });
  router.get('/chats/:chatId/wakeup', validateZod({ params: chatParams }), c.wakeUp);
  router.delete('/chats/:chatId/wakeup', validateZod({ params: chatParams }), c.cancelWakeUp);
  router.get('/chats/:chatId/runs/active', validateZod({ params: chatParams }), c.active);
  router.get('/runs/:runId/events', validateZod({ params: runParams, query: eventsQuery }), c.events);
  router.post('/runs/:runId/interactions/:interactionId', validateZod({ params: interactionParams, body: interactionBody }), c.answer);
  router.post('/runs/:runId/steer', validateZod({ params: runParams, body: steerBody }), c.steer);
  router.post('/runs/:runId/cancel', validateZod({ params: runParams }), c.cancel);
  const supervisor = new RunSupervisor(container.db, manager, container.logger, [() => attachmentService.purgeUnsent(24)]);
  const wakeups = new WakeUpSupervisor(container.db, container.logger, async (wake) => {
    await service.start({ id: wake.user_id, email: null }, wake.chat_id, { message: `${WAKE_PREFIX} ${wake.note}`, model: wake.model, mode: wake.mode as StartRunInput['mode'] });
  });
  return { router, manager, supervisor, wakeups };
}
