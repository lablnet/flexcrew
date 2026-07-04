import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import {
  createChat, deleteChat, getChat, insertMessage, listChats, listMessages, searchChats, updateChat,
  type Chat, type ChatPatch, type StoredMessage,
} from '../model/chatModel.js';
import { getWorkspace } from '../../workspaces/model/workspaceModel.js';

export const DEFAULT_CHAT_TITLE = 'New chat';

export class ChatService {
  constructor(private readonly db: Database) {}

  list(userId: string, archived: boolean, query?: string): Promise<Chat[]> {
    return query ? searchChats(this.db, userId, query, 50) : listChats(this.db, userId, archived);
  }

  async create(userId: string, input: { title?: string; model?: string | null; workspaceId?: string | null }): Promise<Chat> {
    await this.assertWorkspace(userId, input.workspaceId);
    return createChat(this.db, userId, { title: input.title ?? DEFAULT_CHAT_TITLE, model: input.model ?? null, workspaceId: input.workspaceId ?? null });
  }

  async get(userId: string, id: string): Promise<{ chat: Chat; messages: StoredMessage[] }> {
    const chat = await this.require(userId, id);
    return { chat, messages: await listMessages(this.db, userId, id) };
  }

  /** Throws 404 unless the chat belongs to the user. */
  async require(userId: string, id: string): Promise<Chat> {
    const chat = await getChat(this.db, userId, id);
    if (!chat) throw ApiError.notFound('Chat not found');
    return chat;
  }

  async update(userId: string, id: string, patch: ChatPatch): Promise<Chat> {
    await this.assertWorkspace(userId, patch.workspaceId);
    const chat = await updateChat(this.db, userId, id, patch);
    if (!chat) throw ApiError.notFound('Chat not found');
    return chat;
  }

  async remove(userId: string, id: string): Promise<void> {
    if (!(await deleteChat(this.db, userId, id))) throw ApiError.notFound('Chat not found');
  }

  messages(userId: string, chatId: string): Promise<StoredMessage[]> { return listMessages(this.db, userId, chatId); }

  addMessage(userId: string, chatId: string, message: Parameters<typeof insertMessage>[3]): Promise<StoredMessage> {
    return insertMessage(this.db, userId, chatId, message);
  }

  /** A workspace can only be attached by its owner. */
  private async assertWorkspace(userId: string, workspaceId: string | null | undefined): Promise<void> {
    if (!workspaceId) return;
    if (!(await getWorkspace(this.db, userId, workspaceId))) throw ApiError.notFound('Workspace not found');
  }
}
