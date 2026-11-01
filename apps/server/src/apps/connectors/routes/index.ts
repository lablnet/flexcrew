import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';

interface ConnectorRow {
  id: string;
  name: string;
  transport: 'http' | 'sse';
  url: string;
  secret: string | null;
  enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: ConnectorRow) => ({
  id: r.id,
  name: r.name,
  transport: r.transport,
  url: r.url,
  hasSecret: Boolean(r.secret),
  enabled: r.enabled,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  name: z.string().trim().min(1).max(120),
  transport: z.enum(['http', 'sse']).default('http'),
  url: z.string().trim().url().max(2048),
  secret: z.string().trim().max(4096).optional(),
});
const updateBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  enabled: z.boolean().optional(),
  secret: z.string().trim().max(4096).nullable().optional(),
}).refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Hosted HTTP/SSE MCP connector CRUD with encrypted auth tokens (`/api/connectors`). */
export function createConnectorRouter(container: Container): Router {
  const { db, secretBox, env } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const rows = await db.query<ConnectorRow>(
      `select id, name, transport, url, secret, enabled, created_at, updated_at from public.connectors where user_id = $1 order by created_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ connectors: rows.map(toWire) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    await assertSafeModelUrl(body.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const encrypted = body.secret ? secretBox.encrypt(body.secret) : null;
    const [row] = await db.query<ConnectorRow>(
      `insert into public.connectors (user_id, name, transport, url, secret)
       values ($1, $2, $3, $4, $5)
       returning id, name, transport, url, secret, enabled, created_at, updated_at`,
      [currentUser(req).id, body.name, body.transport, body.url, encrypted],
    );
    res.status(201).json(toWire(row));
  });

  router.patch('/:id', validateZod({ params: idParams, body: updateBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof updateBody>>(req);
    const encrypted = body.secret === undefined ? undefined : body.secret ? secretBox.encrypt(body.secret) : null;
    const [row] = await db.query<ConnectorRow>(
      `update public.connectors
         set name = coalesce($3, name),
             enabled = coalesce($4, enabled),
             secret = case when $5::boolean then $6 else secret end,
             updated_at = now()
       where id = $1 and user_id = $2
       returning id, name, transport, url, secret, enabled, created_at, updated_at`,
      [params.id, currentUser(req).id, body.name ?? null, body.enabled ?? null, encrypted !== undefined, encrypted ?? null],
    );
    if (!row) throw ApiError.notFound('Connector not found');
    res.json(toWire(row));
  });

  router.post('/:id/test', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const [row] = await db.query<ConnectorRow>(
      `select id, name, transport, url, secret, enabled, created_at, updated_at from public.connectors where id = $1 and user_id = $2`,
      [params.id, currentUser(req).id],
    );
    if (!row) throw ApiError.notFound('Connector not found');
    await assertSafeModelUrl(row.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (row.secret) headers.Authorization = `Bearer ${secretBox.decrypt(row.secret)}`;
    const response = await fetch(row.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      redirect: 'error',
    });
    const payload = (await response.json().catch(() => null)) as { result?: { tools?: Array<{ name: string; description?: string }> } } | null;
    res.json({ ok: response.ok, status: response.status, tools: payload?.result?.tools ?? [] });
  });

  router.delete('/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.connectors where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Connector not found');
    res.status(204).end();
  });

  return router;
}
