import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface MemoryRow {
  id: string;
  content: string;
  scope: 'global' | 'workspace';
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: MemoryRow) => ({
  id: r.id,
  content: r.content,
  scope: r.scope,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  content: z.string().trim().min(1).max(4000),
  scope: z.enum(['global', 'workspace']).default('global'),
});

/** Persistent agent memory CRUD (`/api/memories`). */
export function createMemoryRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<MemoryRow>(
      `select id, content, scope, created_at, updated_at from public.memories where user_id = $1 order by created_at desc limit 200`,
      [currentUser(req).id],
    );
    res.json({ memories: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<MemoryRow>(
      `insert into public.memories (user_id, content, scope) values ($1, $2, $3) returning id, content, scope, created_at, updated_at`,
      [currentUser(req).id, body.content, body.scope],
    );
    res.status(201).json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.memories where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Memory not found');
    res.status(204).end();
  });

  return router;
}
