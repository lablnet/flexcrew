import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { findPullRequest, isBranch, isRepo } from '../service/github.js';

const tokenBody = z.object({ token: z.string().trim().min(8).max(300).regex(/^[\w-]+$/, 'That does not look like a GitHub token') });
const prQuery = z.object({
  repo: z.string().trim().refine(isRepo, 'Use the form owner/repo'),
  branch: z.string().trim().refine(isBranch, 'That is not a branch name'),
});

/** The user's GitHub token (write-only) and a read-only look at a branch's pull request (`/api/integrations`). */
export function createIntegrationsRouter(container: Container): Router {
  const { db, secretBox } = container;
  const router = Router();

  router.get('/github', async (req, res) => {
    const [row] = await db.query<{ last4: string }>(`select last4 from public.integration_tokens where user_id = $1 and service = 'github'`, [currentUser(req).id]);
    res.json({ connected: Boolean(row), last4: row?.last4 ?? null });
  });

  router.put('/github', validateZod({ body: tokenBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof tokenBody>>(req);
    await db.query(
      `insert into public.integration_tokens (user_id, service, secret, last4) values ($1, 'github', $2, $3)
       on conflict (user_id, service) do update set secret = excluded.secret, last4 = excluded.last4`,
      [currentUser(req).id, secretBox.encrypt(body.token), body.token.slice(-4)]);
    res.json({ connected: true, last4: body.token.slice(-4) });
  });

  router.delete('/github', async (req, res) => {
    await db.query(`delete from public.integration_tokens where user_id = $1 and service = 'github'`, [currentUser(req).id]);
    res.status(204).end();
  });

  router.get('/github/pull', validateZod({ query: prQuery }), async (req, res) => {
    const { query } = getValidated<unknown, z.infer<typeof prQuery>>(req);
    const [row] = await db.query<{ secret: string }>(`select secret from public.integration_tokens where user_id = $1 and service = 'github'`, [currentUser(req).id]);
    if (!row) throw ApiError.badRequest('Add a GitHub token in Settings first.');
    try { res.json({ pull: await findPullRequest(fetch, secretBox.decrypt(row.secret), query.repo, query.branch) }); }
    catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'GitHub could not be reached'); }
  });

  return router;
}
