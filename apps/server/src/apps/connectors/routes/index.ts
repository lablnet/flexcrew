import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import type { SecretBox } from '../../../core/ports/secretBox.js';
import { createGuardedFetch } from '../../../lib/llm/guardedFetch.js';
import { discoverOAuth, registerClient } from '../service/oauthDiscovery.js';
import { buildAuthorizationUrl, createPkcePair, currentAccessToken, exchangeCode, newOAuthState, oauthStatus, readOAuth, STATE_TTL_MINUTES, writeOAuth } from '../service/oauth.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';

interface ConnectorRow {
  id: string;
  name: string;
  transport: 'http' | 'sse';
  url: string;
  secret: string | null;
  oauth: string | null;
  enabled: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: ConnectorRow, secretBox: SecretBox) => ({
  id: r.id,
  name: r.name,
  transport: r.transport,
  url: r.url,
  hasSecret: Boolean(r.secret),
  oauth: oauthStatus(readOAuth(secretBox, r.oauth)),
  enabled: r.enabled,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const oauthConfigBody = z.object({
  authUrl: z.string().trim().url().max(2048),
  tokenUrl: z.string().trim().url().max(2048),
  clientId: z.string().trim().min(1).max(500),
  clientSecret: z.string().trim().max(2000).optional(),
  scope: z.string().trim().max(500).optional(),
});
const oauthStartBody = z.object({ redirectUri: z.string().trim().url().max(2048) });
const oauthCallbackBody = z.object({ code: z.string().min(1).max(4000), state: z.string().min(10).max(200) });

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
      `select id, name, transport, url, secret, oauth, enabled, created_at, updated_at from public.connectors where user_id = $1 order by created_at desc limit 100`,
      [currentUser(req).id],
    );
    res.json({ connectors: rows.map((r) => toWire(r, secretBox)) });
  });

  router.post('/', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    await assertSafeModelUrl(body.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const encrypted = body.secret ? secretBox.encrypt(body.secret) : null;
    const [row] = await db.query<ConnectorRow>(
      `insert into public.connectors (user_id, name, transport, url, secret)
       values ($1, $2, $3, $4, $5)
       returning id, name, transport, url, secret, oauth, enabled, created_at, updated_at`,
      [currentUser(req).id, body.name, body.transport, body.url, encrypted],
    );
    res.status(201).json(toWire(row, secretBox));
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
       returning id, name, transport, url, secret, oauth, enabled, created_at, updated_at`,
      [params.id, currentUser(req).id, body.name ?? null, body.enabled ?? null, encrypted !== undefined, encrypted ?? null],
    );
    if (!row) throw ApiError.notFound('Connector not found');
    res.json(toWire(row, secretBox));
  });

  router.post('/:id/test', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const [row] = await db.query<ConnectorRow>(
      `select id, name, transport, url, secret, oauth, enabled, created_at, updated_at from public.connectors where id = $1 and user_id = $2`,
      [params.id, currentUser(req).id],
    );
    if (!row) throw ApiError.notFound('Connector not found');
    await assertSafeModelUrl(row.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const oauthToken = await currentAccessToken(db, secretBox, createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS), row.id, currentUser(req).id, row.oauth);
    if (oauthToken) headers.Authorization = `Bearer ${oauthToken}`;
    else if (row.secret) headers.Authorization = `Bearer ${secretBox.decrypt(row.secret)}`;
    const response = await createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS)(row.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      redirect: 'error',
    });
    const payload = (await response.json().catch(() => null)) as { result?: { tools?: Array<{ name: string; description?: string }> } } | null;
    res.json({ ok: response.ok, status: response.status, tools: payload?.result?.tools ?? [] });
  });

  // OAuth: the user supplies the provider's endpoints and client; we run authorization code + PKCE.
  router.put('/:id/oauth', validateZod({ params: idParams, body: oauthConfigBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof oauthConfigBody>>(req);
    await assertSafeModelUrl(body.authUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    await assertSafeModelUrl(body.tokenUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const rows = await db.query<ConnectorRow>(
      `update public.connectors set oauth = $3, updated_at = now() where id = $1 and user_id = $2
       returning id, name, transport, url, secret, oauth, enabled, created_at, updated_at`,
      [params.id, currentUser(req).id, writeOAuth(secretBox, body)]);
    if (!rows[0]) throw ApiError.notFound('Connector not found');
    res.json(toWire(rows[0], secretBox));
  });

  // Looks the provider's endpoints up and, when it allows it, registers FlexCrew as a client by itself.
  router.post('/:id/oauth/discover', validateZod({ params: idParams, body: oauthStartBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof oauthStartBody>>(req);
    const [row] = await db.query<ConnectorRow>(`select id, url from public.connectors where id = $1 and user_id = $2`, [params.id, currentUser(req).id]) as ConnectorRow[];
    if (!row) throw ApiError.notFound('Connector not found');
    const safeFetch = createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS);
    await assertSafeModelUrl(row.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const found = await discoverOAuth(safeFetch, row.url);
    if (!found) throw ApiError.badRequest('This server does not publish OAuth settings. Enter them by hand.');
    await assertSafeModelUrl(found.authUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    await assertSafeModelUrl(found.tokenUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    if (!found.registrationUrl) { res.json({ registered: false, authUrl: found.authUrl, tokenUrl: found.tokenUrl, ...(found.scope ? { scope: found.scope } : {}) }); return; }
    await assertSafeModelUrl(found.registrationUrl, env.ALLOW_PRIVATE_MODEL_HOSTS);
    let client: { clientId: string; clientSecret?: string };
    try { client = await registerClient(safeFetch, found.registrationUrl, body.redirectUri); } catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Registration failed'); }
    const rows = await db.query<ConnectorRow>(
      `update public.connectors set oauth = $3, updated_at = now() where id = $1 and user_id = $2
       returning id, name, transport, url, secret, oauth, enabled, created_at, updated_at`,
      [params.id, currentUser(req).id, writeOAuth(secretBox, { authUrl: found.authUrl, tokenUrl: found.tokenUrl, clientId: client.clientId, ...(client.clientSecret ? { clientSecret: client.clientSecret } : {}), ...(found.scope ? { scope: found.scope } : {}) })]);
    res.json({ registered: true, connector: toWire(rows[0]!, secretBox) });
  });

  router.post('/:id/oauth/start', validateZod({ params: idParams, body: oauthStartBody }), async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof oauthStartBody>>(req);
    const userId = currentUser(req).id;
    const redirect = new URL(body.redirectUri);
    const local = ['localhost', '127.0.0.1'].includes(redirect.hostname);
    if (redirect.protocol !== 'https:' && !local) throw ApiError.badRequest('The redirect address must use https');
    if (req.get('origin') && req.get('origin') !== redirect.origin) throw ApiError.badRequest('The redirect address must be on this app');
    const [row] = await db.query<ConnectorRow>(`select id, oauth from public.connectors where id = $1 and user_id = $2`, [params.id, userId]) as ConnectorRow[];
    const cfg = row ? readOAuth(secretBox, row.oauth) : null;
    if (!row) throw ApiError.notFound('Connector not found');
    if (!cfg) throw ApiError.badRequest('Set the OAuth endpoints and client first');
    const { verifier, challenge } = createPkcePair();
    const state = newOAuthState();
    await db.query(`delete from public.connector_oauth_states where created_at < now() - make_interval(mins => $1)`, [STATE_TTL_MINUTES]);
    await db.query(`insert into public.connector_oauth_states (state, connector_id, user_id, verifier, redirect_uri) values ($1, $2, $3, $4, $5)`, [state, params.id, userId, verifier, body.redirectUri]);
    res.json({ url: buildAuthorizationUrl(cfg, body.redirectUri, state, challenge) });
  });

  router.post('/oauth/callback', validateZod({ body: oauthCallbackBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof oauthCallbackBody>>(req);
    const userId = currentUser(req).id;
    // One use only: the state row is removed as it is read.
    const [pending] = await db.query<{ connector_id: string; verifier: string; redirect_uri: string }>(
      `delete from public.connector_oauth_states where state = $1 and user_id = $2 and created_at > now() - make_interval(mins => $3) returning connector_id, verifier, redirect_uri`,
      [body.state, userId, STATE_TTL_MINUTES]);
    if (!pending) throw ApiError.badRequest('This sign-in link expired. Start the connection again.');
    const [row] = await db.query<{ oauth: string | null }>(`select oauth from public.connectors where id = $1 and user_id = $2`, [pending.connector_id, userId]);
    const cfg = readOAuth(secretBox, row?.oauth ?? null);
    if (!cfg) throw ApiError.notFound('Connector not found');
    let connected;
    try {
      connected = await exchangeCode(createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS), cfg, body.code, pending.verifier, pending.redirect_uri);
    } catch (error) {
      throw ApiError.badRequest(error instanceof Error ? error.message : 'Could not complete the sign-in');
    }
    await db.query(`update public.connectors set oauth = $3, updated_at = now() where id = $1 and user_id = $2`, [pending.connector_id, userId, writeOAuth(secretBox, connected)]);
    res.json({ connectorId: pending.connector_id });
  });

  router.delete('/:id/oauth', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query(`update public.connectors set oauth = null, updated_at = now() where id = $1 and user_id = $2 returning id`, [params.id, currentUser(req).id]);
    if (!rows.length) throw ApiError.notFound('Connector not found');
    res.status(204).end();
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
