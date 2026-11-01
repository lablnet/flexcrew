import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import { toWire } from '../model/chatModel.js';
import type { AttachmentService } from '../../attachments/service/attachmentService.js';
import type { ChatService } from '../service/chatService.js';
import type { ChatParams, CreateChatBody, ImportChatsBody, ListQuery, UpdateChatBody } from '../validations/index.js';

export function createChatController(service: ChatService, attachments: AttachmentService): Record<'list' | 'create' | 'importChats' | 'get' | 'update' | 'remove', RequestHandler> {
  return {
    list: async (req, res) => {
      const { query } = getValidated<unknown, ListQuery>(req);
      res.json({ chats: await service.list(currentUser(req).id, query.archived, query.q) });
    },
    create: async (req, res) => {
      const { body } = getValidated<unknown, unknown, CreateChatBody>(req);
      res.status(201).json(await service.create(currentUser(req).id, body));
    },
    importChats: async (req, res) => {
      const { body } = getValidated<unknown, unknown, ImportChatsBody>(req);
      const chats = await service.importMany(currentUser(req).id, body.conversations);
      res.status(201).json({ imported: chats.length, chats });
    },
    get: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      const { chat, messages } = await service.get(currentUser(req).id, params.id);
      res.json({ chat, messages: messages.map(toWire) });
    },
    update: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, UpdateChatBody>(req);
      res.json(await service.update(currentUser(req).id, params.id, body));
    },
    remove: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      const user = currentUser(req);
      await service.require(user.id, params.id); // 404 for chats that are not the user's, before touching anything
      await attachments.deleteForChat(user.id, params.id);
      await service.remove(user.id, params.id);
      res.status(204).end();
    },
  };
}
