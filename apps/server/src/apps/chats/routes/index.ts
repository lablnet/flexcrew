import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createAttachmentService } from '../../attachments/routes/index.js';
import { createChatController } from '../controllers/chatController.js';
import { ChatService } from '../service/chatService.js';
import { chatParams, createChatBody, importChatsBody, listQuery, updateChatBody } from '../validations/index.js';

export function createChatRouter(container: Container, service = new ChatService(container.db)): Router {
  const c = createChatController(service, createAttachmentService(container));
  const router = Router();
  router.get('/', validateZod({ query: listQuery }), c.list);
  router.post('/', validateZod({ body: createChatBody }), c.create);
  router.post('/import', validateZod({ body: importChatsBody }), c.importChats);
  router.get('/:id', validateZod({ params: chatParams }), c.get);
  router.patch('/:id', validateZod({ params: chatParams, body: updateChatBody }), c.update);
  router.delete('/:id', validateZod({ params: chatParams }), c.remove);
  return router;
}
