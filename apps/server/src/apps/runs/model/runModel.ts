import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database, Queryable } from '../../../core/ports/database.js';
import type { RunEvent, RunEventType } from '../service/runManager.js';

/** A run is "alive" while its owner keeps refreshing the heartbeat; otherwise its instance is presumed gone. */
export const HEARTBEAT_STALE_SECONDS = 90;

export const STALE_MESSAGE = 'The server restarted while this reply was being written';

export interface RunRow { id: string; chatId: string; status: 'running' | 'completed' | 'failed' | 'cancelled'; error: string | null }
interface Row { id: string; chat_id: string; status: RunRow['status']; error: string | null }
const toRun = (row: Row): RunRow => ({ id: row.id, chatId: row.chat_id, status: row.status, error: row.error });

/** Registers a run. The partial unique index makes "one active run per chat" hold across every API instance. */
export async function insertRun(db: Queryable, id: string, chatId: string, userId: string): Promise<void> {
  try {
    await db.query('insert into public.runs (id, chat_id, user_id) values ($1, $2, $3)', [id, chatId, userId]);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw ApiError.conflict('This chat is already working on a reply');
    throw error;
  }
}

/**
 * Admits a run: clears the chat's dead runs, enforces the per-user limit and inserts, all under one per-user
 * advisory lock. Without the lock, parallel requests could each see "below the limit" and all be admitted.
 */
export async function admitRun(db: Database, run: { id: string; chatId: string; userId: string; maxPerUser: number }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [run.userId]);
    await failStaleForChat(tx, run.chatId);
    if ((await countActiveForUser(tx, run.userId)) >= run.maxPerUser) throw new ApiError('Too many runs in progress. Wait for one to finish.', 429, 'too_many_runs');
    await insertRun(tx, run.id, run.chatId, run.userId);
  });
}

/** Fails runs of a chat whose owner stopped heartbeating (crashed instance) so the chat is not blocked forever. */
export async function failStaleForChat(db: Queryable, chatId: string): Promise<void> {
  await db.query(
    `update public.runs set status = 'failed', error = $3, finished_at = now()
      where chat_id = $1 and status = 'running' and heartbeat_at < now() - make_interval(secs => $2)`,
    [chatId, HEARTBEAT_STALE_SECONDS, STALE_MESSAGE],
  );
}

export async function countActiveForUser(db: Queryable, userId: string): Promise<number> {
  const rows = await db.query<{ n: string }>(
    `select count(*) as n from public.runs where user_id = $1 and status = 'running' and heartbeat_at > now() - make_interval(secs => $2)`,
    [userId, HEARTBEAT_STALE_SECONDS],
  );
  return Number(rows[0]!.n);
}

export async function finishRun(db: Queryable, id: string, status: Exclude<RunRow['status'], 'running'>, error: string | null): Promise<void> {
  await db.query(`update public.runs set status = $2, error = $3, finished_at = now() where id = $1 and status = 'running'`, [id, status, error]);
}

export async function findRun(db: Queryable, userId: string, id: string): Promise<RunRow | null> {
  const rows = await db.query<Row>('select id, chat_id, status, error from public.runs where id = $1 and user_id = $2', [id, userId]);
  return rows[0] ? toRun(rows[0]) : null;
}

export async function activeRunForChat(db: Queryable, userId: string, chatId: string): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `select id from public.runs where chat_id = $1 and user_id = $2 and status = 'running' and heartbeat_at > now() - make_interval(secs => $3)`,
    [chatId, userId, HEARTBEAT_STALE_SECONDS],
  );
  return rows[0]?.id ?? null;
}

export async function requestCancel(db: Queryable, userId: string, id: string): Promise<boolean> {
  return (await db.query(`update public.runs set cancel_requested = true where id = $1 and user_id = $2 and status = 'running' returning id`, [id, userId])).length > 0;
}

export async function heartbeat(db: Queryable, ids: readonly string[]): Promise<void> {
  if (ids.length) await db.query(`update public.runs set heartbeat_at = now() where id = any($1::uuid[]) and status = 'running'`, [ids]);
}

/** Of the given runs, the ones someone asked to cancel. */
export async function cancelRequested(db: Queryable, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  return (await db.query<{ id: string }>('select id from public.runs where id = any($1::uuid[]) and cancel_requested', [ids])).map((row) => row.id);
}

/** Marks every run whose owner vanished as failed and returns the ids, so their subscribers can be told. */
export async function failAllStale(db: Queryable): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `update public.runs set status = 'failed', error = $2, finished_at = now()
      where status = 'running' and heartbeat_at < now() - make_interval(secs => $1) returning id`,
    [HEARTBEAT_STALE_SECONDS, STALE_MESSAGE],
  );
  return rows.map((row) => row.id);
}

export async function appendEvents(db: Queryable, runId: string, events: readonly RunEvent[]): Promise<void> {
  if (!events.length) return;
  const params: unknown[] = [runId];
  const values = events.map((event) => {
    params.push(event.id, event.type, JSON.stringify(event.data));
    return `($1, $${params.length - 2}, $${params.length - 1}, $${params.length}::jsonb)`;
  });
  await db.query(`insert into public.run_events (run_id, seq, type, data) values ${values.join(', ')} on conflict do nothing`, params);
}

/** Ends a run's stream with an error event after its owner vanished (next sequence number computed in SQL). */
export async function appendTerminalError(db: Queryable, runId: string, message: string): Promise<void> {
  await db.query(
    `insert into public.run_events (run_id, seq, type, data)
     select $1, coalesce(max(seq), 0) + 1, 'error', jsonb_build_object('message', $2::text) from public.run_events where run_id = $1
     on conflict do nothing`,
    [runId, message],
  );
}

export async function readEvents(db: Queryable, runId: string, afterSeq: number, limit = 500): Promise<RunEvent[]> {
  const rows = await db.query<{ seq: number; type: RunEventType; data: unknown }>(
    'select seq, type, data from public.run_events where run_id = $1 and seq > $2 order by seq limit $3', [runId, afterSeq, limit],
  );
  return rows.map((row) => ({ id: row.seq, type: row.type, data: row.data }));
}

export async function purgeEventsOlderThan(db: Queryable, hours: number): Promise<void> {
  await db.query(`delete from public.run_events where created_at < now() - make_interval(hours => $1)`, [hours]);
}
