import type { Queryable } from '../../../core/ports/database.js';

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  kind: 'image' | 'file';
  size: number;
  messageId: string | null;
}

interface Row { id: string; name: string; mime: string; kind: 'image' | 'file'; size: string; message_id: string | null }

const COLUMNS = 'id, name, mime, kind, size, message_id';
const toAttachment = (row: Row): Attachment => ({ id: row.id, name: row.name, mime: row.mime, kind: row.kind, size: Number(row.size), messageId: row.message_id });

export async function insertAttachment(db: Queryable, userId: string, values: Omit<Attachment, 'id' | 'messageId'>): Promise<Attachment> {
  const rows = await db.query<Row>(
    `insert into public.attachments (user_id, name, mime, kind, size) values ($1, $2, $3, $4, $5) returning ${COLUMNS}`,
    [userId, values.name, values.mime, values.kind, values.size],
  );
  return toAttachment(rows[0]!);
}

export async function getAttachment(db: Queryable, userId: string, id: string): Promise<Attachment | null> {
  const rows = await db.query<Row>(`select ${COLUMNS} from public.attachments where user_id = $1 and id = $2`, [userId, id]);
  return rows[0] ? toAttachment(rows[0]) : null;
}

/** Attachments the user uploaded but has not sent yet. */
export async function getUnsent(db: Queryable, userId: string, ids: readonly string[]): Promise<Attachment[]> {
  const rows = await db.query<Row>(
    `select ${COLUMNS} from public.attachments where user_id = $1 and id = any($2::uuid[]) and message_id is null`, [userId, ids],
  );
  return rows.map(toAttachment);
}

export async function linkToMessage(db: Queryable, userId: string, ids: readonly string[], messageId: string): Promise<void> {
  await db.query('update public.attachments set message_id = $3 where user_id = $1 and id = any($2::uuid[])', [userId, ids, messageId]);
}

/** Removes an attachment that was uploaded but never sent. Returns false if it does not exist, is not the user's, or was sent. */
export async function removeUnsent(db: Queryable, userId: string, id: string): Promise<boolean> {
  const rows = await db.query(`delete from public.attachments where user_id = $1 and id = $2 and message_id is null returning id`, [userId, id]);
  return rows.length > 0;
}

/** Ids of the attachments sent in one of the user's chats. */
export async function listForChat(db: Queryable, userId: string, chatId: string): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `select a.id from public.attachments a join public.chat_messages m on m.id = a.message_id where a.user_id = $1 and m.chat_id = $2`, [userId, chatId],
  );
  return rows.map((row) => row.id);
}

export async function removeByIds(db: Queryable, userId: string, ids: readonly string[]): Promise<void> {
  if (ids.length) await db.query('delete from public.attachments where user_id = $1 and id = any($2::uuid[])', [userId, ids]);
}

/** Uploaded-but-never-sent attachments older than the given age, across all users (for the periodic purge). */
export async function listStaleUnsent(db: Queryable, hours: number, limit: number): Promise<Array<{ id: string; userId: string }>> {
  const rows = await db.query<{ id: string; user_id: string }>(
    `select id, user_id from public.attachments where message_id is null and created_at < now() - make_interval(hours => $1) order by created_at limit $2`, [hours, limit],
  );
  return rows.map((row) => ({ id: row.id, userId: row.user_id }));
}

export async function totalBytes(db: Queryable, userId: string): Promise<number> {
  const rows = await db.query<{ total: string | null }>('select coalesce(sum(size), 0) as total from public.attachments where user_id = $1', [userId]);
  return Number(rows[0]!.total);
}
