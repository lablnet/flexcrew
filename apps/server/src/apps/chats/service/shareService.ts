import { randomBytes } from 'node:crypto';
import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import { listMessages, type StoredMessage } from '../model/chatModel.js';
import type { ChatService } from './chatService.js';

export interface SharedChat { title: string; sharedAt: string; messages: Array<Pick<StoredMessage, 'id' | 'role' | 'kind' | 'content' | 'timestamp' | 'model'>> }

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** What a visitor with the link may see: the conversation's words only, never files, tool output or internal fields. */
export function publicMessages(messages: readonly StoredMessage[]): SharedChat['messages'] {
  return messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .map((m) => ({ id: m.id, role: m.role, ...(m.kind ? { kind: m.kind } : {}), content: m.content, timestamp: m.timestamp, ...(m.model ? { model: m.model } : {}) }));
}

export class ShareService {
  constructor(private readonly db: Database, private readonly chats: ChatService) {}

  /** Creates the link for a chat, or returns the existing one (one link per chat). */
  async share(userId: string, chatId: string): Promise<{ token: string }> {
    await this.chats.require(userId, chatId);
    const token = randomBytes(32).toString('base64url');
    const [row] = await this.db.query<{ token: string }>(
      `insert into public.chat_shares (token, chat_id, user_id) values ($1, $2, $3)
       on conflict (chat_id) do update set chat_id = excluded.chat_id returning token`, [token, chatId, userId]);
    return { token: row!.token };
  }

  async current(userId: string, chatId: string): Promise<{ token: string } | null> {
    await this.chats.require(userId, chatId);
    const [row] = await this.db.query<{ token: string }>(`select token from public.chat_shares where chat_id = $1 and user_id = $2`, [chatId, userId]);
    return row ? { token: row.token } : null;
  }

  async revoke(userId: string, chatId: string): Promise<void> {
    await this.chats.require(userId, chatId);
    await this.db.query(`delete from public.chat_shares where chat_id = $1 and user_id = $2`, [chatId, userId]);
  }

  /** Public read. A malformed or unknown token is simply "not found". */
  async read(token: string): Promise<SharedChat> {
    if (!TOKEN_PATTERN.test(token)) throw ApiError.notFound('Link not found');
    const [row] = await this.db.query<{ chat_id: string; user_id: string; title: string; created_at: Date }>(
      `select s.chat_id, s.user_id, c.title, s.created_at from public.chat_shares s join public.chats c on c.id = s.chat_id where s.token = $1`, [token]);
    if (!row) throw ApiError.notFound('Link not found');
    const messages = publicMessages(await listMessages(this.db, row.user_id, row.chat_id));
    return { title: row.title, sharedAt: row.created_at.toISOString(), messages };
  }
}
