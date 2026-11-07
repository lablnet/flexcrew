import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Database } from '../../../core/ports/database.js';
import type { Logger } from '../../../lib/logger/index.js';
import type { AgentTool } from './agentLoop.js';

export const WAKE_PREFIX = '[Wake-up]';
export const MAX_WAKE_MINUTES = 60;
/** A chat may be woken this many times in WAKE_WINDOW_HOURS before the agent has to wait for the user. */
export const MAX_WAKES_IN_WINDOW = 5;
const WAKE_WINDOW_HOURS = 6;
const MAX_PENDING_PER_USER = 20;
const RETRY_BUSY_SECONDS = 60;

/** `wake_me_later`: the agent asks to be messaged again in 1-60 minutes (for example to check on something). */
export function buildWakeTool(db: Database, userId: string, chatId: string, modelId: string, mode: string): AgentTool {
  return {
    describe: (input) => `Wake me in ${String(input.minutes)} min`,
    tool: tool(async ({ minutes, note }) => {
      const [recent] = await db.query<{ n: string }>(
        `select count(*)::text as n from public.chat_wakeups where chat_id = $1 and user_id = $2 and status = 'fired' and fired_at > now() - make_interval(hours => $3)`,
        [chatId, userId, WAKE_WINDOW_HOURS]);
      if (Number(recent?.n ?? 0) >= MAX_WAKES_IN_WINDOW) return '[ERROR] This chat was woken too many times already. Wait for the user to write.';
      const [pending] = await db.query<{ n: string }>(`select count(*)::text as n from public.chat_wakeups where user_id = $1 and status = 'pending' and chat_id <> $2`, [userId, chatId]);
      if (Number(pending?.n ?? 0) >= MAX_PENDING_PER_USER) return '[ERROR] Too many wake-ups are waiting across your chats.';
      await db.transaction(async (tx) => {
        await tx.query(`update public.chat_wakeups set status = 'cancelled' where chat_id = $1 and user_id = $2 and status = 'pending'`, [chatId, userId]);
        await tx.query(
          `insert into public.chat_wakeups (chat_id, user_id, model, mode, note, due_at) values ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))`,
          [chatId, userId, modelId, mode, note, minutes]);
      });
      return `[OK] You will be messaged in ${minutes} minute${minutes === 1 ? '' : 's'}. Finish your reply now.`;
    }, {
      name: 'wake_me_later',
      description: `Ask to be woken in 1-${MAX_WAKE_MINUTES} minutes with a note to yourself, for example to check on something later. A new call replaces the previous one. After calling it, end your reply.`,
      schema: z.object({ minutes: z.number().int().min(1).max(MAX_WAKE_MINUTES), note: z.string().trim().min(1).max(1000) }),
    }),
  };
}

export interface DueWakeUp { id: string; chat_id: string; user_id: string; model: string; mode: string; note: string }

/** Starts runs for wake-ups that came due. Any API instance may run this; each wake-up is claimed by exactly one. */
export class WakeUpSupervisor {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: Database,
    private readonly logger: Logger,
    /** Starts the wake-up's run. Throws when the chat is busy or the run cannot start. */
    private readonly startRun: (wake: DueWakeUp) => Promise<void>,
    private readonly intervalMs = 20_000,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, this.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    try {
      const due = await this.db.query<DueWakeUp>(
        `update public.chat_wakeups set status = 'fired', fired_at = now()
          where id in (select id from public.chat_wakeups where status = 'pending' and due_at <= now() order by due_at limit 10 for update skip locked)
          returning id, chat_id, user_id, model, mode, note`);
      for (const wake of due) {
        try {
          await this.startRun(wake);
        } catch (error) {
          // Usually "this chat is already working on a reply": try again shortly instead of losing the wake-up.
          this.logger.warn({ err: error, wakeId: wake.id }, 'wakeup.start_failed');
          await this.db.query(
            `insert into public.chat_wakeups (chat_id, user_id, model, mode, note, due_at)
             select $1, $2, $3, $4, $5, now() + make_interval(secs => $6)
              where not exists (select 1 from public.chat_wakeups where chat_id = $1 and status = 'pending')`,
            [wake.chat_id, wake.user_id, wake.model, wake.mode, wake.note, RETRY_BUSY_SECONDS]).catch(() => undefined);
        }
      }
    } catch (error) {
      this.logger.error({ err: error }, 'wakeup.tick_failed');
    }
  }
}
