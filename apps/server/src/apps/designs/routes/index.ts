import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface DesignRow {
  id: string;
  title: string;
  nodes_json: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: DesignRow) => ({
  id: r.id,
  title: r.title,
  nodes: Array.isArray(r.nodes_json) ? r.nodes_json : [],
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

export const designNodeSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  kind: z.enum(['frame', 'card', 'button', 'text']),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(1).max(10_000),
  height: z.number().finite().min(1).max(10_000),
  fill: z.string().max(40),
  textColor: z.string().max(40),
  label: z.string().max(1000),
  radius: z.number().finite().min(0).max(256),
  /** Id of a frame this layer opens when clicked in the exported prototype. */
  link: z.string().max(100).optional(),
  /** Entrance animation played in the exported prototype. */
  animation: z.enum(['none', 'fade', 'slide-up', 'pop', 'pulse']).optional(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  title: z.string().trim().min(1).max(200),
  nodes: z.array(designNodeSchema).max(500).default([]),
});
const updateBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  nodes: z.array(designNodeSchema).max(500).optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** CRUD endpoints for user-owned UI/UX design documents (`/api/designs`). */
export function createDesignRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<DesignRow>(
      `select id, title, nodes_json, created_at, updated_at from public.designs where user_id = $1 order by updated_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ designs: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<DesignRow>(
      `insert into public.designs (user_id, title, nodes_json) values ($1, $2, $3::jsonb) returning id, title, nodes_json, created_at, updated_at`,
      [currentUser(req).id, body.title, JSON.stringify(body.nodes)],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    const [row] = await db.query<DesignRow>(
      `update public.designs
         set title = coalesce($3, title),
             nodes_json = coalesce($4::jsonb, nodes_json),
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, title, nodes_json, created_at, updated_at`,
      [params.id, currentUser(req).id, body.title ?? null, body.nodes ? JSON.stringify(body.nodes) : null],
    );
    if (!row) throw ApiError.notFound('Design not found');
    res.json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.designs where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Design not found');
    res.status(204).end();
  });

  return router;
}
