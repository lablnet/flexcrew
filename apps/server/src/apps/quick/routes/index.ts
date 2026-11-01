import { Router } from 'express';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { textOf } from '../../runs/service/agentLoop.js';
import { parseModelId } from '../../runs/service/runService.js';

const quickChatBody = z.object({
  model: z.string().trim().min(3).max(200),
  message: z.string().trim().min(1).max(60_000),
  system: z.string().max(8000).optional(),
});

const raceBody = z.object({
  prompt: z.string().trim().min(1).max(60_000),
  models: z.array(z.string().trim().min(3).max(200)).min(2).max(4),
});

/**
 * Non-persisted quick completions (`/api/quick`):
 * - `POST /chat`: Side Chat & Private Mode (nothing saved to Postgres)
 * - `POST /race`: Race Mode (runs 2-4 BYOK models in parallel and compares outputs + latency)
 */
export function createQuickRouter(container: Container): Router {
  const keys = new ProviderKeyService(container.db, container.secretBox);
  const router = Router();

  router.post('/chat', validateZod({ body: quickChatBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof quickChatBody>>(req);
    const { provider, model: modelName } = parseModelId(body.model);
    const creds = await keys.resolve(currentUser(req).id, provider);
    const llm = await container.modelFactory.create({ provider, model: modelName, ...creds });
    const started = Date.now();
    const reply = await llm.invoke([
      new SystemMessage(body.system ?? 'You are FlexCrew in a quick side chat. Be concise and direct.'),
      new HumanMessage(body.message),
    ]);
    res.json({ text: textOf(reply.content), durationMs: Date.now() - started });
  });

  router.post('/race', validateZod({ body: raceBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof raceBody>>(req);
    const userId = currentUser(req).id;

    const results = await Promise.all(body.models.map(async (modelId) => {
      const started = Date.now();
      try {
        const { provider, model: modelName } = parseModelId(modelId);
        const creds = await keys.resolve(userId, provider);
        const llm = await container.modelFactory.create({ provider, model: modelName, ...creds });
        const reply = await llm.invoke([
          new SystemMessage('You are FlexCrew. Answer clearly and concisely.'),
          new HumanMessage(body.prompt),
        ]);
        return { model: modelId, text: textOf(reply.content), durationMs: Date.now() - started, error: null };
      } catch (error) {
        return {
          model: modelId,
          text: '',
          durationMs: Date.now() - started,
          error: error instanceof Error ? error.message : 'Model failed',
        };
      }
    }));

    res.json({ results });
  });

  return router;
}
