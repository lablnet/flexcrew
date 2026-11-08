import type { Database, Queryable } from '../../../core/ports/database.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { LEASE_MS, clampCreatedAt, continuesFrom, leaseDecision, leaseHeldBy } from './syncPolicy.js';

export interface SyncMessageInput {
  clientId: string;
  parentClientId?: string | null;
  role: 'user' | 'assistant' | 'system' | 'tool' | 'activity';
  kind?: 'text' | 'markdown' | 'diff' | 'output' | null;
  content: string;
  createdAt?: string;
}

interface ChatRow {
  id: string; title: string; model: string | null; pinned: boolean; archived: boolean; meta_rev: number;
  sync_key: string | null; origin: string; sync_owner: string | null; sync_lease_until: Date | string | null; updated_at: Date | string;
}

const COLUMNS = 'id, title, model, pinned, archived, meta_rev, sync_key, origin, sync_owner, sync_lease_until, updated_at';
const toWire = (r: ChatRow) => ({
  id: r.id, title: r.title, model: r.model, pinned: r.pinned, archived: r.archived, metaRev: r.meta_rev, syncKey: r.sync_key, origin: r.origin,
  leaseOwner: r.sync_lease_until && new Date(r.sync_lease_until) > new Date() ? r.sync_owner : null, updatedAt: new Date(r.updated_at).toISOString(),
});

/** Every query is scoped by `user_id`; another user's chat behaves exactly like a missing one. */
export class SyncService {
  constructor(private readonly db: Database) {}

  async upsertChat(userId: string, input: { syncKey: string; title: string; model?: string | null }) {
    const [row] = await this.db.query<ChatRow>(
      `insert into public.chats (user_id, title, model, origin, sync_key) values ($1, $2, $3, 'desktop', $4)
       on conflict (user_id, sync_key) where sync_key is not null do update set updated_at = public.chats.updated_at
       returning ${COLUMNS}`, [userId, input.title, input.model ?? null, input.syncKey]);
    return toWire(row!);
  }

  async listChanged(userId: string, since: string | null) {
    const rows = await this.db.query<ChatRow>(
      `select ${COLUMNS} from public.chats where user_id = $1 and ($2::timestamptz is null or updated_at > $2::timestamptz)
        order by updated_at asc limit 200`, [userId, since]);
    const tails = rows.length ? await this.db.query<{ chat_id: string; client_id: string | null }>(
      `select distinct on (chat_id) chat_id, client_id from public.chat_messages where chat_id = any($1::uuid[]) and client_id is not null order by chat_id, seq desc`,
      [rows.map((r) => r.id)]) : [];
    const tail = new Map(tails.map((t) => [t.chat_id, t.client_id]));
    return rows.map((r) => ({ ...toWire(r), tailClientId: tail.get(r.id) ?? null }));
  }

  async patch(userId: string, chatId: string, input: { metaRev: number; title?: string; pinned?: boolean; archived?: boolean }) {
    const rows = await this.db.query<ChatRow>(
      `update public.chats set title = coalesce($4, title), pinned = coalesce($5, pinned), archived = coalesce($6, archived),
              meta_rev = meta_rev + 1, updated_at = now()
        where id = $1 and user_id = $2 and meta_rev = $3 returning ${COLUMNS}`,
      [chatId, userId, input.metaRev, input.title ?? null, input.pinned ?? null, input.archived ?? null]);
    if (rows[0]) return toWire(rows[0]);
    await this.owned(this.db, userId, chatId); // 404 for a missing/foreign chat, otherwise it is a stale revision
    throw ApiError.conflict('This chat changed elsewhere. Reload it and try again.');
  }

  /** Turning sync off for good: removes the cloud copy (messages go with it). */
  async remove(userId: string, chatId: string): Promise<void> {
    const rows = await this.db.query(`delete from public.chats where id = $1 and user_id = $2 and origin = 'desktop' returning id`, [chatId, userId]);
    if (!rows.length) throw ApiError.notFound('Chat not found');
  }

  async acquireLease(userId: string, chatId: string, device: string, takeOver: boolean) {
    return this.db.transaction(async (tx) => {
      const chat = await this.lockChat(tx, userId, chatId);
      const now = new Date();
      const lease = { owner: chat.sync_owner, until: chat.sync_lease_until ? new Date(chat.sync_lease_until) : null };
      if (leaseDecision(lease, device, now, takeOver) === 'held') throw new ApiError('Another device is working in this chat.', 409, 'lease_held');
      const until = new Date(now.getTime() + LEASE_MS);
      await tx.query(`update public.chats set sync_owner = $2, sync_lease_until = $3 where id = $1`, [chatId, device, until]);
      return { owner: device, until: until.toISOString() };
    });
  }

  async releaseLease(userId: string, chatId: string, device: string) {
    await this.db.query(`update public.chats set sync_owner = null, sync_lease_until = null where id = $1 and user_id = $2 and sync_owner = $3`, [chatId, userId, device]);
  }

  /** Idempotent append: known `clientId`s are skipped, so a retry after a dropped response is safe. */
  async append(userId: string, chatId: string, device: string, afterClientId: string | null, messages: SyncMessageInput[]) {
    return this.db.transaction(async (tx) => {
      const chat = await this.lockChat(tx, userId, chatId);
      const now = new Date();
      const lease = { owner: chat.sync_owner, until: chat.sync_lease_until ? new Date(chat.sync_lease_until) : null };
      if (!leaseHeldBy(lease, device, now)) throw new ApiError('Take this chat first: another device holds it.', 409, 'lease_required');

      const known = new Set((await tx.query<{ client_id: string }>(`select client_id from public.chat_messages where chat_id = $1 and client_id = any($2::uuid[])`,
        [chatId, messages.map((m) => m.clientId)])).map((r) => r.client_id));
      const fresh = messages.filter((m) => !known.has(m.clientId));
      const [tail] = await tx.query<{ client_id: string | null }>(`select client_id from public.chat_messages where chat_id = $1 and client_id is not null order by seq desc limit 1`, [chatId]);
      // A fully known batch is a retry; anything new must continue exactly from the server's tail.
      if (fresh.length && !continuesFrom(afterClientId, tail?.client_id ?? null)) {
        throw Object.assign(new ApiError('Out of step with the server. Resend from the tail.', 409, 'gap'), { details: { tailClientId: tail?.client_id ?? null } });
      }

      const ids = new Map<string, string>();
      let parent = chat.active_leaf_id;
      for (const m of fresh) {
        let parentId = parent;
        if (m.parentClientId) {
          parentId = ids.get(m.parentClientId) ?? (await tx.query<{ id: string }>(`select id from public.chat_messages where chat_id = $1 and client_id = $2`, [chatId, m.parentClientId]))[0]?.id ?? parent;
        }
        const [row] = await tx.query<{ id: string }>(
          `insert into public.chat_messages (chat_id, user_id, parent_id, role, kind, content, client_id, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [chatId, userId, parentId, m.role, m.kind ?? null, m.content, m.clientId, clampCreatedAt(m.createdAt, now)]);
        ids.set(m.clientId, row!.id);
        parent = row!.id;
      }
      if (fresh.length) await tx.query(`update public.chats set active_leaf_id = $2, last_message_at = now(), updated_at = now(), sync_lease_until = $3 where id = $1`,
        [chatId, parent, new Date(now.getTime() + LEASE_MS)]);
      return { accepted: fresh.length, duplicates: messages.length - fresh.length };
    });
  }

  async messagesAfter(userId: string, chatId: string, afterSeq: number, limit = 100) {
    await this.owned(this.db, userId, chatId);
    const rows = await this.db.query<{ seq: string; id: string; client_id: string | null; parent_client_id: string | null; role: string; kind: string | null; content: string; created_at: Date | string }>(
      `select m.seq::text, m.id, m.client_id, p.client_id as parent_client_id, m.role, m.kind, m.content, m.created_at
         from public.chat_messages m left join public.chat_messages p on p.id = m.parent_id
        where m.chat_id = $1 and m.seq > $2 order by m.seq asc limit $3`, [chatId, afterSeq, Math.min(limit, 200)]);
    return rows.map((r) => ({ seq: Number(r.seq), id: r.id, clientId: r.client_id, parentClientId: r.parent_client_id, role: r.role, kind: r.kind, content: r.content, createdAt: new Date(r.created_at).toISOString() }));
  }

  private async owned(q: Queryable, userId: string, chatId: string) {
    const [row] = await q.query<{ id: string }>(`select id from public.chats where id = $1 and user_id = $2`, [chatId, userId]);
    if (!row) throw ApiError.notFound('Chat not found');
  }

  private async lockChat(q: Queryable, userId: string, chatId: string) {
    const [row] = await q.query<ChatRow & { active_leaf_id: string | null }>(
      `select ${COLUMNS}, active_leaf_id from public.chats where id = $1 and user_id = $2 for update`, [chatId, userId]);
    if (!row) throw ApiError.notFound('Chat not found');
    return row;
  }
}
