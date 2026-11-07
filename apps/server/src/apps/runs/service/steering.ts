import type { Database } from '../../../core/ports/database.js';

export const MAX_PENDING_STEERING = 5;

/** Messages added to a turn while it runs. Stored in Postgres so any API instance can add and the owner can take. */
export class SteeringService {
  constructor(private readonly db: Database) {}

  /** Queues text for a run that is still running and belongs to the user. False when there is nothing to steer. */
  async add(userId: string, runId: string, text: string): Promise<boolean> {
    const rows = await this.db.query(
      `insert into public.run_steering (run_id, user_id, text)
       select r.id, r.user_id, $3 from public.runs r
        where r.id = $1 and r.user_id = $2 and r.status = 'running'
          and (select count(*) from public.run_steering s where s.run_id = r.id and s.status = 'pending') < $4
       returning id`,
      [runId, userId, text, MAX_PENDING_STEERING]);
    return rows.length > 0;
  }

  /** Takes every waiting message, oldest first. Each is returned exactly once. */
  async take(userId: string, runId: string): Promise<string[]> {
    const rows = await this.db.query<{ text: string }>(
      `update public.run_steering set status = 'taken' where run_id = $1 and user_id = $2 and status = 'pending' returning text, created_at`,
      [runId, userId]) as Array<{ text: string; created_at?: Date }>;
    return rows.sort((a, b) => +new Date(a.created_at ?? 0) - +new Date(b.created_at ?? 0)).map((r) => r.text);
  }
}
