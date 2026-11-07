import type { Database } from '../ports/database.js';

/** Counts requests per bucket in a fixed window, shared by every API instance. */
export interface RateStore {
  /** Records one hit and returns the count in the current window and when that window ends (epoch ms). */
  hit(bucket: string, windowMs: number, now: number): Promise<{ count: number; resetAt: number }>;
}

/** Postgres-backed fixed-window counters. Old windows are removed now and then by whichever instance notices. */
export class PostgresRateStore implements RateStore {
  private lastSweep = 0;
  constructor(private readonly db: Database) {}

  async hit(bucket: string, windowMs: number, now: number): Promise<{ count: number; resetAt: number }> {
    const start = Math.floor(now / windowMs) * windowMs;
    const [row] = await this.db.query<{ hits: number }>(
      `insert into public.rate_limits (bucket, window_start, hits) values ($1, to_timestamp($2 / 1000.0), 1)
       on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1 returning hits`,
      [bucket, start]);
    if (now - this.lastSweep > 10 * 60_000) {
      this.lastSweep = now;
      void this.db.query(`delete from public.rate_limits where window_start < now() - interval '1 hour'`).catch(() => undefined);
    }
    return { count: row?.hits ?? 1, resetAt: start + windowMs };
  }
}
