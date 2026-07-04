import type { Queryable } from '../../../core/ports/database.js';

export interface ExportedMessage { role: string; kind: string | null; content: string; createdAt: string }
export interface ExportedChat { id: string; title: string; model: string | null; createdAt: string; messages: ExportedMessage[] }

export async function exportChats(db: Queryable, userId: string): Promise<ExportedChat[]> {
  const chats = await db.query<{ id: string; title: string; model: string | null; created_at: Date }>(
    'select id, title, model, created_at from public.chats where user_id = $1 order by created_at', [userId],
  );
  const messages = await db.query<{ chat_id: string; role: string; kind: string | null; content: string; created_at: Date }>(
    `select m.chat_id, m.role, m.kind, m.content, m.created_at from public.chat_messages m
      where m.user_id = $1 order by m.chat_id, m.seq`, [userId],
  );
  return chats.map((chat) => ({
    id: chat.id, title: chat.title, model: chat.model, createdAt: chat.created_at.toISOString(),
    messages: messages.filter((m) => m.chat_id === chat.id).map((m) => ({ role: m.role, kind: m.kind, content: m.content, createdAt: m.created_at.toISOString() })),
  }));
}

export async function listWorkspaceIds(db: Queryable, userId: string): Promise<Array<{ id: string; name: string }>> {
  return db.query<{ id: string; name: string }>('select id, name from public.workspaces where user_id = $1 order by created_at', [userId]);
}

export async function listProviders(db: Queryable, userId: string): Promise<Array<{ provider: string; last4: string | null; baseUrl: string | null }>> {
  const rows = await db.query<{ provider: string; last4: string | null; base_url: string | null }>(
    'select provider, last4, base_url from public.provider_keys where user_id = $1 order by provider', [userId],
  );
  return rows.map((row) => ({ provider: row.provider, last4: row.last4, baseUrl: row.base_url }));
}
