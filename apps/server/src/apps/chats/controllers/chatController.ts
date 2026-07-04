import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { ChatService } from '../service/chatService.js';
import type { ChatParams, CreateChatBody, ListQuery, UpdateChatBody } from '../validations/index.js';

export function createChatController(service: ChatService): Record<'list' | 'create' | 'get' | 'update' | 'remove', RequestHandler> {
  return {
    list: async (req, res) => {
      const { query } = getValidated<unknown, ListQuery>(req);
      res.json({ chats: await service.list(currentUser(req).id, query.archived, query.q) });
    },
    create: async (req, res) => {
      const { body } = getValidated<unknown, unknown, CreateChatBody>(req);
      res.status(201).json(await service.create(currentUser(req).id, body));
    },
    get: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      res.json(await service.get(currentUser(req).id, params.id));
    },
    update: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, UpdateChatBody>(req);
      res.json(await service.update(currentUser(req).id, params.id, body));
    },
    remove: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      await service.remove(currentUser(req).id, params.id);
      res.status(204).end();
    },
  };
}
