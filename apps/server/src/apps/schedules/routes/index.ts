import { Router } from 'express';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { textOf } from '../../runs/service/agentLoop.js';

interface ScheduleRow {
  id: string;
  name: string;
  cron: string;
  prompt: string;
  webhook_url: string;
  enabled: boolean;
  last_run_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: ScheduleRow) => ({
  id: r.id,
  name: r.name,
  cron: r.cron,
  prompt: r.prompt,
  webhookUrl: r.webhook_url,
  enabled: r.enabled,
  lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  name: z.string().trim().min(1).max(200),
  cron: z.string().trim().min(1).max(100),
  prompt: z.string().trim().min(1).max(10_000),
  webhookUrl: z.string().trim().max(2048).default(''),
});
const updateBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  cron: z.string().trim().min(1).max(100).optional(),
  prompt: z.string().trim().min(1).max(10_000).optional(),
  webhookUrl: z.string().trim().max(2048).optional(),
  enabled: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Scheduled tasks CRUD and on-demand SSRF-guarded webhook trigger (`/api/schedules`). */
export function createScheduleRouter(container: Container): Router {
  const { db, env } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<ScheduleRow>(
      `select id, name, cron, prompt, webhook_url, enabled, last_run_at, created_at, updated_at from public.schedules where user_id = $1 order by created_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ schedules: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    if (body.webhookUrl) await assertSafeModelUrl(body.webhookUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const [row] = await db.query<ScheduleRow>(
      `insert into public.schedules (user_id, name, cron, prompt, webhook_url)
       values ($1, $2, $3, $4, $5)
       returning id, name, cron, prompt, webhook_url, enabled, last_run_at, created_at, updated_at`,
      [currentUser(req).id, body.name, body.cron, body.prompt, body.webhookUrl],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    if (body.webhookUrl) await assertSafeModelUrl(body.webhookUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const [row] = await db.query<ScheduleRow>(
      `update public.schedules
         set name = coalesce($3, name),
             cron = coalesce($4, cron),
             prompt = coalesce($5, prompt),
             webhook_url = coalesce($6, webhook_url),
             enabled = coalesce($7, enabled),
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, name, cron, prompt, webhook_url, enabled, last_run_at, created_at, updated_at`,
      [params.id, currentUser(req).id, body.name ?? null, body.cron ?? null, body.prompt ?? null, body.webhookUrl ?? null, body.enabled ?? null],
    );
    if (!row) throw ApiError.notFound('Schedule not found');
    res.json(toWire(row));
  });

  router.get('/:id/runs', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const runs = await db.query<{ id: string; status: string; output: string; webhook_status: number | null; started_at: Date | string; finished_at: Date | string }>(
      `select id, status, output, webhook_status, started_at, finished_at from public.schedule_runs where schedule_id = $1 and user_id = $2 order by started_at desc limit 25`,
      [params.id, currentUser(req).id],
    );
    res.json({
      runs: runs.map((r) => ({
        id: r.id,
        status: r.status,
        output: r.output,
        webhookStatus: r.webhook_status,
        startedAt: new Date(r.started_at).toISOString(),
        finishedAt: new Date(r.finished_at).toISOString(),
      })),
    });
  });

  router.post('/:id/run', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const userId = currentUser(req).id;
    const [row] = await db.query<ScheduleRow>(
      `update public.schedules set last_run_at = now(), updated_at = now() where id = $1 and user_id = $2
       returning id, name, cron, prompt, webhook_url, enabled, last_run_at, created_at, updated_at`,
      [params.id, userId],
    );
    if (!row) throw ApiError.notFound('Schedule not found');

    const startedAt = new Date();
    let output = '';
    let status: 'completed' | 'failed' = 'completed';
    try {
      const keySvc = new ProviderKeyService(db, container.secretBox);
      const saved = await keySvc.list(userId);
      const first = saved[0];
      if (first) {
        const defaultModels: Record<string, string> = { openai: 'gpt-4o-mini', anthropic: 'claude-3-5-haiku-latest', google: 'gemini-2.5-flash' };
        const modelName = defaultModels[first.provider];
        if (modelName) {
          const creds = await keySvc.resolve(userId, first.provider);
          const llm = await container.modelFactory.create({ provider: first.provider, model: modelName, ...creds });
          const reply = await llm.invoke([
            new SystemMessage('You are FlexCrew running a scheduled automation task. Be concise and structured.'),
            new HumanMessage(row.prompt),
          ]);
          output = textOf(reply.content);
        }
      }
      if (!output) output = `Triggered "${row.name}" (no BYOK model configured for automated LLM output).`;
    } catch (err) {
      status = 'failed';
      output = err instanceof Error ? err.message : 'Scheduled run failed';
    }

    let webhookStatus: number | null = null;
    if (row.webhook_url) {
      await assertSafeModelUrl(row.webhook_url, env.ALLOW_PRIVATE_MODEL_HOSTS);
      const response = await fetch(row.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'schedule.run', scheduleId: row.id, name: row.name, status, output: output.slice(0, 4000), ranAt: row.last_run_at }),
        redirect: 'error',
      });
      webhookStatus = response.status;
    }

    await db.query(
      `insert into public.schedule_runs (schedule_id, user_id, status, output, webhook_status, started_at, finished_at)
       values ($1, $2, $3, $4, $5, $6, now())`,
      [row.id, userId, status, output.slice(0, 20_000), webhookStatus, startedAt.toISOString()],
    ).catch(() => undefined);

    res.json({ schedule: toWire(row), status, output, webhookStatus });
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.schedules where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Schedule not found');
    res.status(204).end();
  });

  return router;
}
