import type { Queryable } from '../../../core/ports/database.js';

export interface Chat {
  id: string;
  title: string;
  model: string | null;
  workspaceId: string | null;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  /** Present on search hits: a short excerpt around the match. */
  snippet?: string;
}

/** Wire shape matches the UI's `ChatMessage`. */
export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool' | 'activity';
  kind?: 'text' | 'markdown' | 'diff' | 'output';
  content: string;
  timestamp: string;
  model?: string;
  /** Pairs a tool result with its activity label. */
  meta?: string;
}

interface ChatRow {
  id: string; title: string; model: string | null; workspace_id: string | null; pinned: boolean; archived: boolean;
  created_at: Date; updated_at: Date; last_message_at: Date | null; snippet?: string;
}
interface MessageRow {
  id: string; role: StoredMessage['role']; kind: StoredMessage['kind'] | null; content: string;
  meta: { model?: string; label?: string }; created_at: Date;
}

const CHAT_COLUMNS = 'id, title, model, workspace_id, pinned, archived, created_at, updated_at, last_message_at';

const toChat = (row: ChatRow): Chat => ({
  id: row.id, title: row.title, model: row.model, workspaceId: row.workspace_id, pinned: row.pinned, archived: row.archived,
  createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), lastMessageAt: row.last_message_at?.toISOString() ?? null,
  ...(row.snippet ? { snippet: row.snippet } : {}),
});

const toMessage = (row: MessageRow): StoredMessage => ({
  id: row.id, role: row.role, ...(row.kind ? { kind: row.kind } : {}), content: row.content, timestamp: row.created_at.toISOString(),
  ...(row.meta.model ? { model: row.meta.model } : {}), ...(row.meta.label ? { meta: row.meta.label } : {}),
});

export async function listChats(db: Queryable, userId: string, archived: boolean): Promise<Chat[]> {
  const rows = await db.query<ChatRow>(
    `select ${CHAT_COLUMNS} from public.chats where user_id = $1 and archived = $2
     order by pinned desc, coalesce(last_message_at, created_at) desc limit 500`,
    [userId, archived],
  );
  return rows.map(toChat);
}

/** Full-text search over message bodies; one hit per chat, newest first. */
export async function searchChats(db: Queryable, userId: string, query: string, limit: number): Promise<Chat[]> {
  const rows = await db.query<ChatRow>(
    `select distinct on (c.id) c.id, c.title, c.model, c.workspace_id, c.pinned, c.archived, c.created_at, c.updated_at, c.last_message_at,
            ts_headline('simple', m.content, websearch_to_tsquery('simple', $2), 'MaxFragments=1, MaxWords=20, MinWords=8') as snippet
       from public.chats c join public.chat_messages m on m.chat_id = c.id
      where c.user_id = $1 and m.user_id = $1 and m.content_tsv @@ websearch_to_tsquery('simple', $2)
      order by c.id, m.seq desc
      limit $3`,
    [userId, query, limit],
  );
  return rows.map(toChat).sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
}

export async function getChat(db: Queryable, userId: string, id: string): Promise<Chat | null> {
  const rows = await db.query<ChatRow>(`select ${CHAT_COLUMNS} from public.chats where user_id = $1 and id = $2`, [userId, id]);
  return rows[0] ? toChat(rows[0]) : null;
}

export async function createChat(
  db: Queryable, userId: string, values: { title: string; model: string | null; workspaceId: string | null },
): Promise<Chat> {
  const rows = await db.query<ChatRow>(
    `insert into public.chats (user_id, title, model, workspace_id) values ($1, $2, $3, $4) returning ${CHAT_COLUMNS}`,
    [userId, values.title, values.model, values.workspaceId],
  );
  return toChat(rows[0]!);
}

export interface ChatPatch { title?: string; pinned?: boolean; archived?: boolean; model?: string | null; workspaceId?: string | null }

export async function updateChat(db: Queryable, userId: string, id: string, patch: ChatPatch): Promise<Chat | null> {
  const columns: Record<string, string> = { title: 'title', pinned: 'pinned', archived: 'archived', model: 'model', workspaceId: 'workspace_id' };
  const sets: string[] = [];
  const params: unknown[] = [userId, id];
  for (const [key, column] of Object.entries(columns)) {
    if (key in patch) { params.push((patch as Record<string, unknown>)[key]); sets.push(`${column} = $${params.length}`); }
  }
  if (!sets.length) return getChat(db, userId, id);
  const rows = await db.query<ChatRow>(
    `update public.chats set ${sets.join(', ')}, updated_at = now() where user_id = $1 and id = $2 returning ${CHAT_COLUMNS}`, params,
  );
  return rows[0] ? toChat(rows[0]) : null;
}

export async function deleteChat(db: Queryable, userId: string, id: string): Promise<boolean> {
  return (await db.query('delete from public.chats where user_id = $1 and id = $2 returning id', [userId, id])).length > 0;
}

export async function listMessages(db: Queryable, userId: string, chatId: string): Promise<StoredMessage[]> {
  const rows = await db.query<MessageRow>(
    `select id, role, kind, content, meta, created_at from public.chat_messages where user_id = $1 and chat_id = $2 order by seq`, [userId, chatId],
  );
  return rows.map(toMessage);
}

export async function insertMessage(
  db: Queryable, userId: string, chatId: string,
  message: { role: StoredMessage['role']; kind?: StoredMessage['kind']; content: string; model?: string; label?: string },
): Promise<StoredMessage> {
  const meta = { ...(message.model ? { model: message.model } : {}), ...(message.label ? { label: message.label } : {}) };
  const rows = await db.query<MessageRow>(
    `insert into public.chat_messages (chat_id, user_id, role, kind, content, meta) values ($1, $2, $3, $4, $5, $6::jsonb)
     returning id, role, kind, content, meta, created_at`,
    [chatId, userId, message.role, message.kind ?? null, message.content, JSON.stringify(meta)],
  );
  await db.query('update public.chats set last_message_at = now(), updated_at = now() where id = $1 and user_id = $2', [chatId, userId]);
  return toMessage(rows[0]!);
}
