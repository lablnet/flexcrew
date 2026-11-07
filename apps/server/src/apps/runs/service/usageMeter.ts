import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';

export interface DayUsage { input: number; output: number; total: number; limit: number }

/** Counts the tokens a user's runs use per UTC day and refuses new runs past the daily limit (0 = no limit). */
export class UsageMeter {
  constructor(private readonly db: Database, private readonly dailyLimit: number) {}

  async today(userId: string): Promise<DayUsage> {
    const [row] = await this.db.query<{ input_tokens: string; output_tokens: string }>(
      `select input_tokens, output_tokens from public.usage_daily where user_id = $1 and day = (now() at time zone 'utc')::date`, [userId]);
    const input = Number(row?.input_tokens ?? 0);
    const output = Number(row?.output_tokens ?? 0);
    return { input, output, total: input + output, limit: this.dailyLimit };
  }

  /** Throws 429 when today's tokens already reached the limit. A run that starts below it may finish above it. */
  async assertWithinLimit(userId: string): Promise<void> {
    if (this.dailyLimit <= 0) return;
    if ((await this.today(userId)).total >= this.dailyLimit) {
      throw new ApiError('You reached today\'s token limit. It resets at midnight UTC.', 429, 'usage_limit');
    }
  }

  async record(userId: string, usage: { input: number; output: number }): Promise<void> {
    if (!usage.input && !usage.output) return;
    await this.db.query(
      `insert into public.usage_daily (user_id, day, input_tokens, output_tokens) values ($1, (now() at time zone 'utc')::date, $2, $3)
       on conflict (user_id, day) do update set input_tokens = public.usage_daily.input_tokens + excluded.input_tokens, output_tokens = public.usage_daily.output_tokens + excluded.output_tokens`,
      [userId, usage.input, usage.output]);
  }
}
