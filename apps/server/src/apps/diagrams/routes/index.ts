import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface DiagramRow {
  id: string;
  title: string;
  source: string;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: DiagramRow) => ({
  id: r.id,
  title: r.title,
  source: r.source,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  title: z.string().trim().min(1).max(200),
  source: z.string().max(100_000).default(''),
});
const updateBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  source: z.string().max(100_000).optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** CRUD endpoints for user-owned Mermaid diagrams (`/api/diagrams`). */
export function createDiagramRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<DiagramRow>(
      `select id, title, source, created_at, updated_at from public.diagrams where user_id = $1 order by updated_at desc limit 200`,
      [currentUser(req).id],
    );
    res.json({ diagrams: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<DiagramRow>(
      `insert into public.diagrams (user_id, title, source) values ($1, $2, $3) returning id, title, source, created_at, updated_at`,
      [currentUser(req).id, body.title, body.source],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    const [row] = await db.query<DiagramRow>(
      `update public.diagrams
         set title = coalesce($3, title),
             source = coalesce($4, source),
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, title, source, created_at, updated_at`,
      [params.id, currentUser(req).id, body.title ?? null, body.source ?? null],
    );
    if (!row) throw ApiError.notFound('Diagram not found');
    res.json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.diagrams where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Diagram not found');
    res.status(204).end();
  });

  return router;
}
