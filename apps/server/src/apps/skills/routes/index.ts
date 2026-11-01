import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface SkillRow {
  id: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: SkillRow) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  instructions: r.instructions,
  enabled: r.enabled,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  name: z.string().trim().min(1).max(120).transform((s) => s.toLowerCase().replace(/\s+/g, '-')),
  description: z.string().trim().max(500).default(''),
  instructions: z.string().trim().min(1).max(20_000),
});
const updateBody = z.object({
  description: z.string().trim().max(500).optional(),
  instructions: z.string().trim().min(1).max(20_000).optional(),
  enabled: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Reusable user SKILL.md instruction packs (`/api/skills`). */
export function createSkillRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<SkillRow>(
      `select id, name, description, instructions, enabled, created_at, updated_at from public.skills where user_id = $1 order by name asc limit 200`,
      [currentUser(req).id],
    );
    res.json({ skills: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<SkillRow>(
      `insert into public.skills (user_id, name, description, instructions)
       values ($1, $2, $3, $4)
       on conflict (user_id, name) do update
         set description = excluded.description,
             instructions = excluded.instructions,
             updated_at = now()
       returning id, name, description, instructions, enabled, created_at, updated_at`,
      [currentUser(req).id, body.name, body.description, body.instructions],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    const [row] = await db.query<SkillRow>(
      `update public.skills
         set description = coalesce($3, description),
             instructions = coalesce($4, instructions),
             enabled = coalesce($5, enabled),
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, name, description, instructions, enabled, created_at, updated_at`,
      [params.id, currentUser(req).id, body.description ?? null, body.instructions ?? null, body.enabled ?? null],
    );
    if (!row) throw ApiError.notFound('Skill not found');
    res.json(toWire(row));
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.skills where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Skill not found');
    res.status(204).end();
  });

  return router;
}
