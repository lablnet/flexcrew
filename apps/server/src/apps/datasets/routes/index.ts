import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface DatasetRow {
  id: string;
  name: string;
  description: string;
  columns_json: unknown;
  rows_json: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: DatasetRow) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  columns: Array.isArray(r.columns_json) ? (r.columns_json as string[]) : [],
  rows: Array.isArray(r.rows_json) ? (r.rows_json as Array<Record<string, string>>) : [],
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

import { templateBody, type TemplateInput } from '../service/extraction.js';
import { runTemplate, type TemplateRow } from '../service/templateRunner.js';

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(1000).default(''),
  columns: z.array(z.string().min(1).max(120)).min(1).max(100),
  rows: z.array(z.record(z.string(), z.string())).max(5000).default([]),
});

/** CRUD endpoints for DataHub datasets (`/api/datasets`). */
export function createDatasetRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  // Extraction templates. Registered before `/:id` routes so "templates" is never read as an id.
  const toTemplate = (r: TemplateRow & { next_run_at: Date | string | null; last_run_at: Date | string | null; last_status: string | null }) => ({
    id: r.id, name: r.name, url: r.url, rowSelector: r.row_selector, fields: r.fields, intervalHours: r.interval_hours,
    nextRunAt: r.next_run_at ? new Date(r.next_run_at).toISOString() : null, lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null, lastStatus: r.last_status,
  });
  const templateColumns = 'id, user_id, name, url, row_selector, fields, interval_hours, next_run_at, last_run_at, last_status';

  router.get('/templates', async (req, res) => {
    const rows = await db.query<Parameters<typeof toTemplate>[0]>(`select ${templateColumns} from public.datahub_templates where user_id = $1 order by created_at desc limit 50`, [currentUser(req).id]);
    res.json({ templates: rows.map(toTemplate) });
  });

  router.post('/templates', validateZod({ body: templateBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, TemplateInput>(req);
    const userId = currentUser(req).id;
    const [count] = await db.query<{ n: string }>(`select count(*)::text as n from public.datahub_templates where user_id = $1`, [userId]);
    if (Number(count?.n ?? 0) >= 50) throw ApiError.conflict('You can keep up to 50 templates. Delete one first.');
    const [row] = await db.query<Parameters<typeof toTemplate>[0]>(
      `insert into public.datahub_templates (user_id, name, url, row_selector, fields, interval_hours, next_run_at)
       values ($1, $2, $3, $4, $5::jsonb, $6, case when $6::int is null then null else now() + make_interval(hours => $6::int) end) returning ${templateColumns}`,
      [userId, body.name, body.url, body.rowSelector, JSON.stringify(body.fields), body.intervalHours]);
    res.status(201).json(toTemplate(row!));
  });

  router.delete('/templates/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query(`delete from public.datahub_templates where id = $1 and user_id = $2 returning id`, [params.id, currentUser(req).id]);
    if (!rows.length) throw ApiError.notFound('Template not found');
    res.status(204).end();
  });

  router.post('/templates/:id/run', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const [row] = await db.query<TemplateRow>(`select id, user_id, name, url, row_selector, fields, interval_hours from public.datahub_templates where id = $1 and user_id = $2`, [params.id, currentUser(req).id]);
    if (!row) throw ApiError.notFound('Template not found');
    res.json(await runTemplate(container, row));
  });

  router.get('/', async (req, res) => {
    const rows = await db.query<DatasetRow>(
      `select id, name, description, columns_json, rows_json, created_at, updated_at from public.datasets where user_id = $1 order by updated_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ datasets: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<DatasetRow>(
      `insert into public.datasets (user_id, name, description, columns_json, rows_json)
       values ($1, $2, $3, $4::jsonb, $5::jsonb)
       returning id, name, description, columns_json, rows_json, created_at, updated_at`,
      [currentUser(req).id, body.name, body.description, JSON.stringify(body.columns), JSON.stringify(body.rows)],
    );
    res.status(201).json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.datasets where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Dataset not found');
    res.status(204).end();
  });

  return router;
}
