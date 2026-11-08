import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { SyncService, type SyncMessageInput } from '../service/syncService.js';
import { MAX_BATCH } from '../service/syncPolicy.js';

const idParams = z.object({ id: z.uuid() });
const device = z.string().trim().min(1).max(100);
const chatBody = z.object({ syncKey: z.string().trim().min(1).max(200), title: z.string().trim().min(1).max(200), model: z.string().trim().max(200).nullable().optional() });
const patchBody = z.object({ metaRev: z.number().int().min(0), title: z.string().trim().min(1).max(200).optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() });
const leaseBody = z.object({ device, takeOver: z.boolean().default(false) });
const appendBody = z.object({
  device,
  afterClientId: z.uuid().nullable().default(null),
  messages: z.array(z.object({
    clientId: z.uuid(), parentClientId: z.uuid().nullable().optional(),
    role: z.enum(['user', 'assistant', 'system', 'tool', 'activity']), kind: z.enum(['text', 'markdown', 'diff', 'output']).nullable().optional(),
    content: z.string().max(200_000), createdAt: z.string().max(40).optional(),
  })).min(1).max(MAX_BATCH),
});
const listQuery = z.object({ since: z.string().max(40).optional() });
const afterQuery = z.object({ after: z.coerce.number().int().min(0).default(0) });
const releaseQuery = z.object({ device });

/** Desktop <-> cloud sync (`/api/sync`, see docs/chat-sync.md). */
export function createSyncRouter(container: Container, service = new SyncService(container.db)): Router {
  const router = Router();
  const wrap = (fn: (req: Parameters<Parameters<typeof router.get>[1]>[0], res: Parameters<Parameters<typeof router.get>[1]>[1]) => Promise<void>) =>
    (req: Parameters<typeof fn>[0], res: Parameters<typeof fn>[1], next: (e?: unknown) => void) => { fn(req, res).catch(next); };

  router.post('/chats', validateZod({ body: chatBody }), wrap(async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof chatBody>>(req);
    res.json(await service.upsertChat(currentUser(req).id, body));
  }));
  router.get('/chats', validateZod({ query: listQuery }), wrap(async (req, res) => {
    const { query } = getValidated<unknown, z.infer<typeof listQuery>>(req);
    res.json({ chats: await service.listChanged(currentUser(req).id, query.since ?? null) });
  }));
  router.patch('/chats/:id', validateZod({ params: idParams, body: patchBody }), wrap(async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof patchBody>>(req);
    res.json(await service.patch(currentUser(req).id, params.id, body));
  }));
  router.delete('/chats/:id', validateZod({ params: idParams }), wrap(async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    await service.remove(currentUser(req).id, params.id);
    res.status(204).end();
  }));
  router.post('/chats/:id/lease', validateZod({ params: idParams, body: leaseBody }), wrap(async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof leaseBody>>(req);
    res.json(await service.acquireLease(currentUser(req).id, params.id, body.device, body.takeOver));
  }));
  router.delete('/chats/:id/lease', validateZod({ params: idParams, query: releaseQuery }), wrap(async (req, res) => {
    const { params, query } = getValidated<z.infer<typeof idParams>, z.infer<typeof releaseQuery>>(req);
    await service.releaseLease(currentUser(req).id, params.id, query.device);
    res.status(204).end();
  }));
  router.post('/chats/:id/messages', validateZod({ params: idParams, body: appendBody }), wrap(async (req, res) => {
    const { params, body } = getValidated<z.infer<typeof idParams>, unknown, z.infer<typeof appendBody>>(req);
    res.json(await service.append(currentUser(req).id, params.id, body.device, body.afterClientId, body.messages as SyncMessageInput[]));
  }));
  router.get('/chats/:id/messages', validateZod({ params: idParams, query: afterQuery }), wrap(async (req, res) => {
    const { params, query } = getValidated<z.infer<typeof idParams>, z.infer<typeof afterQuery>>(req);
    res.json({ messages: await service.messagesAfter(currentUser(req).id, params.id, query.after) });
  }));
  return router;
}
