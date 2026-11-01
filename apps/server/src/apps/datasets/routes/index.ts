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
