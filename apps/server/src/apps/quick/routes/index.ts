import { Router } from 'express';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { runAgentLoop, textOf, type AgentTool } from '../../runs/service/agentLoop.js';
import { buildStudioTools, STUDIO_MODES, STUDIO_PROMPTS } from '../../runs/service/studioTools.js';
import { buildUserTools } from '../../runs/service/userTools.js';
import { buildWebTools } from '../../runs/service/webTools.js';
import { parseModelId } from '../../runs/service/runService.js';

const quickChatBody = z.object({
  model: z.string().trim().min(3).max(200),
  message: z.string().trim().min(1).max(60_000),
  system: z.string().max(8000).optional(),
});

const studioBody = z.object({
  mode: z.enum(STUDIO_MODES as unknown as [string, ...string[]]),
  model: z.string().trim().min(3).max(200),
  message: z.string().trim().min(1).max(20_000),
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

  // Studio assistant: the agent loop with the studio's tools. It edits the user's own documents; nothing is stored as a chat.
  router.post('/studio', validateZod({ body: studioBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof studioBody>>(req);
    const mode = body.mode as (typeof STUDIO_MODES)[number];
    const userId = currentUser(req).id;
    const { provider, model: modelName } = parseModelId(body.model);
    const creds = await keys.resolve(userId, provider);
    const llm = await container.modelFactory.create({ provider, model: modelName, ...creds });
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const steps: string[] = [];
    const tools: AgentTool[] = [...buildStudioTools(container.db, userId, mode), ...buildUserTools(container.db, userId), ...buildWebTools(abort.signal)];
    const result = await runAgentLoop({
      model: llm, tools, signal: abort.signal, maxSteps: 12,
      system: `You are FlexCrew, a capable and concise AI assistant.${STUDIO_PROMPTS[mode]}`,
      history: [new HumanMessage(body.message)],
      // Decision: studio calls are one-shot HTTP requests with no way to ask the user, so there is no `confirm`
      // and tools that need approval (finance remove_holding) are denied here; the user removes them in the UI.
      hooks: { onDelta: () => undefined, onInterimText: () => undefined, onToolStart: (c) => { steps.push(c.label); }, onToolEnd: () => undefined },
    });
    res.json({ text: result.exhausted ? 'I ran out of steps before finishing. Ask me to continue.' : result.text, steps });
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
