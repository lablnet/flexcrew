import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createAttachmentService } from '../../attachments/routes/index.js';
import { createChatController } from '../controllers/chatController.js';
import { ShareService } from '../service/shareService.js';
import { ChatService } from '../service/chatService.js';
import { chatParams, forkBody, createChatBody, importChatsBody, listQuery, updateChatBody } from '../validations/index.js';

export function createChatRouter(container: Container, service = new ChatService(container.db)): Router {
  const c = createChatController(service, createAttachmentService(container));
  const shares = new ShareService(container.db, service);
  const router = Router();
  router.get('/', validateZod({ query: listQuery }), c.list);
  router.post('/', validateZod({ body: createChatBody }), c.create);
  router.post('/import', validateZod({ body: importChatsBody }), c.importChats);
  router.get('/:id', validateZod({ params: chatParams }), c.get);
  router.patch('/:id', validateZod({ params: chatParams, body: updateChatBody }), c.update);
  router.delete('/:id', validateZod({ params: chatParams }), c.remove);
  router.post('/:id/fork', validateZod({ params: chatParams, body: forkBody }), async (req, res, next) => {
    try { res.status(201).json(await service.fork(currentUser(req).id, String(req.params.id), (req.body as { messageId: string }).messageId)); } catch (error) { next(error); }
  });
  router.get('/:id/share', validateZod({ params: chatParams }), async (req, res, next) => {
    try { res.json({ share: await shares.current(currentUser(req).id, String(req.params.id)) }); } catch (error) { next(error); }
  });
  router.post('/:id/share', validateZod({ params: chatParams }), async (req, res, next) => {
    try { res.status(201).json(await shares.share(currentUser(req).id, String(req.params.id))); } catch (error) { next(error); }
  });
  router.delete('/:id/share', validateZod({ params: chatParams }), async (req, res, next) => {
    try { await shares.revoke(currentUser(req).id, String(req.params.id)); res.status(204).end(); } catch (error) { next(error); }
  });
  return router;
}
