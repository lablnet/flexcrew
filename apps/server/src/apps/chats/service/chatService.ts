import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import {
  createChat, deleteChat, forkBeforeMessage, getChat, insertMessage, listChats, listMessages, listModelWindow, searchChats, switchVersion, updateChat,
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

  /** Imports one or more conversations with all of their message turns atomically. */
  async importMany(
    userId: string,
    conversations: ReadonlyArray<{ title: string; messages: ReadonlyArray<{ role: 'user' | 'assistant'; content: string }> }>,
  ): Promise<Chat[]> {
    return this.db.transaction(async (tx) => {
      const created: Chat[] = [];
      for (const conv of conversations) {
        const chat = await createChat(tx, userId, { title: conv.title, model: null, workspaceId: null });
        for (const msg of conv.messages) {
          await insertMessage(tx, userId, chat.id, { role: msg.role, kind: msg.role === 'assistant' ? 'markdown' : 'text', content: msg.content });
        }
        created.push(chat);
      }
      return created;
    });
  }

  /**
   * A new chat holding this chat's conversation up to and including `messageId` (a message on the active path).
   * Words only: files sent with messages stay with the original chat.
   */
  async fork(userId: string, chatId: string, messageId: string): Promise<Chat> {
    const source = await this.require(userId, chatId);
    const path = await listMessages(this.db, userId, chatId);
    const end = path.findIndex((m) => m.id === messageId);
    if (end < 0) throw ApiError.notFound('Message not found');
    return this.db.transaction(async (tx) => {
      const chat = await createChat(tx, userId, { title: `Fork of ${source.title}`.slice(0, 120), model: source.model, workspaceId: source.workspaceId });
      for (const m of path.slice(0, end + 1)) {
        await insertMessage(tx, userId, chat.id, { role: m.role, ...(m.kind ? { kind: m.kind } : {}), content: m.content, ...(m.model ? { model: m.model } : {}), ...(m.usage ? { usage: m.usage } : {}), ...(m.meta ? { label: m.meta } : {}) });
      }
      return chat;
    });
  }

  messages(userId: string, chatId: string): Promise<StoredMessage[]> { return listMessages(this.db, userId, chatId); }

  /** The newest messages that fit a character budget, for building model history without loading the whole chat. */
  recentForModel(userId: string, chatId: string, maxChars: number): Promise<StoredMessage[]> { return listModelWindow(this.db, userId, chatId, maxChars); }

  addMessage(userId: string, chatId: string, message: Parameters<typeof insertMessage>[3]): Promise<StoredMessage> {
    // One transaction so the new message and the chat's leaf pointer never disagree.
    return this.db.transaction((tx) => insertMessage(tx, userId, chatId, message));
  }

  /**
   * Appends a user message, optionally as an edit: the conversation first rewinds to just before `editMessageId`.
   * Rewind and insert happen in one transaction, so a failure can never leave the chat rewound without the new message.
   */
  appendUserMessage(userId: string, chatId: string, input: { editMessageId?: string; message: Parameters<typeof insertMessage>[3] }): Promise<StoredMessage> {
    return this.db.transaction(async (tx) => {
      if (input.editMessageId && !(await forkBeforeMessage(tx, userId, chatId, input.editMessageId))) throw ApiError.notFound('Message not found');
      return insertMessage(tx, userId, chatId, input.message);
    });
  }

  async selectVersion(userId: string, chatId: string, forkId: string, index: number): Promise<StoredMessage[]> {
    await this.require(userId, chatId);
    if (!(await switchVersion(this.db, userId, chatId, forkId, index))) throw ApiError.notFound('Version not found');
    return listMessages(this.db, userId, chatId);
  }

  /** A workspace can only be attached by its owner. */
  private async assertWorkspace(userId: string, workspaceId: string | null | undefined): Promise<void> {
    if (!workspaceId) return;
    if (!(await getWorkspace(this.db, userId, workspaceId))) throw ApiError.notFound('Workspace not found');
  }
}
