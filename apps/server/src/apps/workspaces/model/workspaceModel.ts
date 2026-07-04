import type { Queryable } from '../../../core/ports/database.js';

export interface Workspace {
  id: string;
  name: string;
  quotaBytes: number;
  createdAt: string;
  updatedAt: string;
}

interface Row { id: string; name: string; quota_bytes: string; created_at: Date; updated_at: Date }

const COLUMNS = 'id, name, quota_bytes, created_at, updated_at';
const toWorkspace = (row: Row): Workspace => ({
  id: row.id, name: row.name, quotaBytes: Number(row.quota_bytes), createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
});

export async function listWorkspaces(db: Queryable, userId: string): Promise<Workspace[]> {
  return (await db.query<Row>(`select ${COLUMNS} from public.workspaces where user_id = $1 order by created_at desc`, [userId])).map(toWorkspace);
}

/** Ownership is part of the lookup: another user's id behaves exactly like a missing one. */
export async function getWorkspace(db: Queryable, userId: string, id: string): Promise<Workspace | null> {
  const rows = await db.query<Row>(`select ${COLUMNS} from public.workspaces where user_id = $1 and id = $2`, [userId, id]);
  return rows[0] ? toWorkspace(rows[0]) : null;
}

export async function createWorkspace(db: Queryable, userId: string, name: string): Promise<Workspace> {
  const rows = await db.query<Row>(`insert into public.workspaces (user_id, name) values ($1, $2) returning ${COLUMNS}`, [userId, name]);
  return toWorkspace(rows[0]!);
}

export async function renameWorkspace(db: Queryable, userId: string, id: string, name: string): Promise<Workspace | null> {
  const rows = await db.query<Row>(
    `update public.workspaces set name = $3, updated_at = now() where user_id = $1 and id = $2 returning ${COLUMNS}`, [userId, id, name],
  );
  return rows[0] ? toWorkspace(rows[0]) : null;
}

export async function deleteWorkspace(db: Queryable, userId: string, id: string): Promise<boolean> {
  return (await db.query('delete from public.workspaces where user_id = $1 and id = $2 returning id', [userId, id])).length > 0;
}
