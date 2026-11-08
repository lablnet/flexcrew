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
  /** `desktop` for a chat that came from the desktop app. */
  origin?: 'web' | 'desktop';
  /** The device working in this chat right now (its lease is live), else null. */
  leaseOwner?: string | null;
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
  usage?: { input: number; output: number };
  /** Pairs a tool result with its activity label. */
  meta?: string;
  /** Files and images sent with a user message. `storedPath` is the attachment id (fetched via the attachments API). */
  attachments?: Array<{ id: string; name: string; kind: 'image' | 'file'; mimeType: string; size: number; storedPath: string }>;
  /** What the model was shown for a user message (text files inlined). Internal: stripped from API responses. */
  modelText?: string;
  /** User messages only: the id the UI passes back to edit this message. */
  sourceId?: string;
  /** User messages that have edited versions: position among them ("‹ 2 / 3 ›"). */
  branch?: { forkId: string; position: number; count: number };
}

/** `forkId` for versions of the very first message (which has no parent). */
export const ROOT_FORK = 'root';

interface ChatRow {
  id: string; title: string; model: string | null; workspace_id: string | null; pinned: boolean; archived: boolean;
  created_at: Date; updated_at: Date; last_message_at: Date | null; snippet?: string;
  origin?: string; sync_owner?: string | null; sync_lease_until?: Date | null;
}
export interface AttachmentMeta { id: string; name: string; mime: string; kind: 'image' | 'file'; size: number }

interface MessageRow {
  id: string; role: StoredMessage['role']; kind: StoredMessage['kind'] | null; content: string;
  meta: { model?: string; usage?: { input: number; output: number }; label?: string; attachments?: AttachmentMeta[]; modelText?: string }; created_at: Date;
}

/** Drops internal fields before a message leaves the API. */
export const toWire = ({ modelText: _modelText, ...message }: StoredMessage): Omit<StoredMessage, 'modelText'> => message;

const CHAT_COLUMNS = 'id, title, model, workspace_id, pinned, archived, created_at, updated_at, last_message_at, origin, sync_owner, sync_lease_until';

const toChat = (row: ChatRow): Chat => ({
  id: row.id, title: row.title, model: row.model, workspaceId: row.workspace_id, pinned: row.pinned, archived: row.archived,
  createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), lastMessageAt: row.last_message_at?.toISOString() ?? null,
  origin: row.origin === 'desktop' ? 'desktop' : 'web',
  leaseOwner: row.sync_owner && row.sync_lease_until && new Date(row.sync_lease_until) > new Date() ? row.sync_owner : null,
  ...(row.snippet ? { snippet: row.snippet.replace(/<\/?b>/g, '') } : {}),
});

const toMessage = (row: MessageRow): StoredMessage => ({
  id: row.id, role: row.role, ...(row.kind ? { kind: row.kind } : {}), content: row.content, timestamp: row.created_at.toISOString(),
  ...(row.meta.model ? { model: row.meta.model } : {}), ...(row.meta.usage ? { usage: row.meta.usage } : {}), ...(row.meta.label ? { meta: row.meta.label } : {}),
  ...(row.meta.attachments?.length ? { attachments: row.meta.attachments.map((a) => ({ id: a.id, name: a.name, kind: a.kind, mimeType: a.mime, size: a.size, storedPath: a.id })) } : {}),
  ...(row.meta.modelText ? { modelText: row.meta.modelText } : {}),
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

/**
 * The conversation currently shown: the chain of messages from the first one to the chat's active leaf,
 * with version info on user messages that have been edited.
 */
export async function listMessages(db: Queryable, userId: string, chatId: string): Promise<StoredMessage[]> {
  const path = await db.query<MessageRow & { parent_id: string | null }>(
    `with recursive path as (
       select m.id, m.parent_id, m.role, m.kind, m.content, m.meta, m.created_at, 0 as depth
         from public.chat_messages m join public.chats c on c.active_leaf_id = m.id
        where c.id = $2 and c.user_id = $1 and m.user_id = $1 and m.chat_id = $2
       union all
       select p.id, p.parent_id, p.role, p.kind, p.content, p.meta, p.created_at, path.depth + 1
         from public.chat_messages p join path on p.id = path.parent_id
        where p.user_id = $1 and p.chat_id = $2
     )
     select id, parent_id, role, kind, content, meta, created_at from path order by depth desc`,
    [userId, chatId],
  );
  if (!path.length) return [];

  const siblings = await db.query<{ id: string; parent_id: string | null }>(
    `select id, parent_id from public.chat_messages where chat_id = $1 and user_id = $2 and role = 'user' order by seq`, [chatId, userId],
  );
  const groups = new Map<string, string[]>();
  for (const row of siblings) {
    const key = row.parent_id ?? ROOT_FORK;
    groups.set(key, [...(groups.get(key) ?? []), row.id]);
  }

  return path.map((row) => {
    const message = toMessage(row);
    if (row.role !== 'user') return message;
    const forkId = row.parent_id ?? ROOT_FORK;
    const versions = groups.get(forkId) ?? [];
    return { ...message, sourceId: row.id, ...(versions.length > 1 ? { branch: { forkId, position: versions.indexOf(row.id) + 1, count: versions.length } } : {}) };
  });
}

/**
 * The newest part of the active conversation, oldest first, stopping once roughly `maxChars` of user and assistant
 * text has been collected. Walking back from the leaf in SQL means a very long chat is never loaded in full just
 * to be trimmed afterwards. The message that crosses the budget is included; callers trim precisely.
 */
export async function listModelWindow(db: Queryable, userId: string, chatId: string, maxChars: number): Promise<StoredMessage[]> {
  const rows = await db.query<MessageRow>(
    `with recursive path as (
       select m.id, m.parent_id, m.role, m.kind, m.content, m.meta, m.created_at, 0 as depth,
              case when m.role in ('user', 'assistant') then length(coalesce(m.meta->>'modelText', m.content)) else 0 end as used
         from public.chat_messages m join public.chats c on c.active_leaf_id = m.id
        where c.id = $2 and c.user_id = $1 and m.user_id = $1 and m.chat_id = $2
       union all
       select p.id, p.parent_id, p.role, p.kind, p.content, p.meta, p.created_at, path.depth + 1,
              path.used + case when p.role in ('user', 'assistant') then length(coalesce(p.meta->>'modelText', p.content)) else 0 end
         from public.chat_messages p join path on p.id = path.parent_id
        where path.used < $3 and path.role <> 'system' and p.user_id = $1 and p.chat_id = $2
     )
     select id, role, kind, content, meta, created_at from path order by depth desc`,
    [userId, chatId, maxChars],
  );
  return rows.map(toMessage);
}

/** Appends a message after the chat's current leaf and makes it the new leaf. Run inside a transaction. */
export async function insertMessage(
  db: Queryable, userId: string, chatId: string,
  message: { role: StoredMessage['role']; kind?: StoredMessage['kind']; content: string; model?: string; usage?: { input: number; output: number }; label?: string; attachments?: AttachmentMeta[]; modelText?: string },
): Promise<StoredMessage> {
  const meta = {
    ...(message.model ? { model: message.model } : {}), ...(message.usage ? { usage: message.usage } : {}), ...(message.label ? { label: message.label } : {}),
    ...(message.attachments?.length ? { attachments: message.attachments } : {}), ...(message.modelText ? { modelText: message.modelText } : {}),
  };
  const rows = await db.query<MessageRow>(
    `insert into public.chat_messages (chat_id, user_id, parent_id, role, kind, content, meta)
     select c.id, c.user_id, c.active_leaf_id, $3, $4, $5, $6::jsonb from public.chats c where c.id = $1 and c.user_id = $2
     returning id, role, kind, content, meta, created_at`,
    [chatId, userId, message.role, message.kind ?? null, message.content, JSON.stringify(meta)],
  );
  const inserted = rows[0]!;
  await db.query(
    'update public.chats set active_leaf_id = $3, last_message_at = now(), updated_at = now() where id = $1 and user_id = $2',
    [chatId, userId, inserted.id],
  );
  return toMessage(inserted);
}

/** Moves the chat back to just before a user message so a replacement can be appended (an edit). Returns false if it is not one of the chat's user messages. */
export async function forkBeforeMessage(db: Queryable, userId: string, chatId: string, messageId: string): Promise<boolean> {
  const rows = await db.query<{ parent_id: string | null }>(
    `select parent_id from public.chat_messages where id = $1 and chat_id = $2 and user_id = $3 and role = 'user'`, [messageId, chatId, userId],
  );
  if (!rows.length) return false;
  await db.query('update public.chats set active_leaf_id = $3, updated_at = now() where id = $1 and user_id = $2', [chatId, userId, rows[0]!.parent_id]);
  return true;
}

/** Shows another version of an edited message: its branch's most recent conversation. Returns false for an unknown version. */
export async function switchVersion(db: Queryable, userId: string, chatId: string, forkId: string, index: number): Promise<boolean> {
  const versions = await db.query<{ id: string }>(
    `select id from public.chat_messages
      where chat_id = $1 and user_id = $2 and role = 'user' and parent_id is not distinct from $3::uuid order by seq`,
    [chatId, userId, forkId === ROOT_FORK ? null : forkId],
  );
  const target = versions[index];
  if (!target) return false;

  // Follow the newest child at each step to the end of that branch.
  const leaf = await db.query<{ id: string }>(
    `with recursive walk as (
       select id, 0 as depth from public.chat_messages where id = $1 and chat_id = $2 and user_id = $3
       union all
       select (select c.id from public.chat_messages c where c.parent_id = walk.id and c.chat_id = $2 and c.user_id = $3 order by c.seq desc limit 1), walk.depth + 1
         from walk where exists (select 1 from public.chat_messages c where c.parent_id = walk.id and c.chat_id = $2 and c.user_id = $3)
     )
     select id from walk order by depth desc limit 1`,
    [target.id, chatId, userId],
  );
  await db.query('update public.chats set active_leaf_id = $3, updated_at = now() where id = $1 and user_id = $2', [chatId, userId, leaf[0]!.id]);
  return true;
}
