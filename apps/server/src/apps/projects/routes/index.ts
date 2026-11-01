import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  instructions: string;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: ProjectRow) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  instructions: r.instructions,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).default(''),
  instructions: z.string().trim().max(10_000).default(''),
});
const updateBody = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(10_000).optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Cowork Projects CRUD (`/api/projects`). */
export function createProjectRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<ProjectRow>(
      `select id, name, description, instructions, created_at, updated_at from public.projects where user_id = $1 order by updated_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ projects: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<ProjectRow>(
      `insert into public.projects (user_id, name, description, instructions) values ($1, $2, $3, $4) returning id, name, description, instructions, created_at, updated_at`,
      [currentUser(req).id, body.name, body.description, body.instructions],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    const [row] = await db.query<ProjectRow>(
      `update public.projects
         set name = coalesce($3, name),
             description = coalesce($4, description),
             instructions = coalesce($5, instructions),
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, name, description, instructions, created_at, updated_at`,
      [params.id, currentUser(req).id, body.name ?? null, body.description ?? null, body.instructions ?? null],
    );
    if (!row) throw ApiError.notFound('Project not found');
    res.json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.projects where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Project not found');
    res.status(204).end();
  });

  return router;
}
