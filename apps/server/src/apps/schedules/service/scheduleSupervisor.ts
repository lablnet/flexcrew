import { HumanMessage } from '@langchain/core/messages';
import type { Container } from '../../../core/container.js';
import type { Database } from '../../../core/ports/database.js';
import { createGuardedFetch } from '../../../lib/llm/guardedFetch.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import { runAgentLoop, type AgentTool } from '../../runs/service/agentLoop.js';
import { parseModelId } from '../../runs/service/runService.js';
import { readOnlyTools } from '../../runs/service/readOnlyTools.js';
import { buildUserTools } from '../../runs/service/userTools.js';
import { buildWebTools } from '../../runs/service/webTools.js';
import { matchesCron } from './cronMatch.js';

interface ScheduleRow {
  id: string;
  user_id: string;
  name: string;
  cron: string;
  prompt: string;
  webhook_url: string;
  last_run_at: Date | string | null;
}

const RUN_TIMEOUT_MS = 120_000;
const MAX_STEPS = 8;

const DEFAULT_MODELS: Record<string, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  google: 'gemini-2.5-flash',
};

/**
 * Nobody is there to approve, so an unattended run gets read-only tools only: no memory writes or deletes, no
 * connector (MCP) tools, nothing with an approval step.
 */
export function scheduledRunTools(db: Database, userId: string, signal: AbortSignal): AgentTool[] {
  return readOnlyTools([...buildUserTools(db, userId), ...buildWebTools(signal)]);
}

/** Executes one schedule using the owner's BYOK key, logs to `schedule_runs`, and fires any configured webhook. */
export async function executeSchedule(container: Container, row: ScheduleRow): Promise<{ status: 'completed' | 'failed'; output: string; webhookStatus: number | null }> {
  const { db, env, secretBox, modelFactory } = container;
  const startedAt = new Date();
  let output = '';
  let status: 'completed' | 'failed' = 'completed';

  try {
    const keySvc = new ProviderKeyService(db, secretBox);
    const [own] = await db.query<{ model: string }>(`select model from public.schedules where id = $1 and user_id = $2`, [row.id, row.user_id]).catch(() => []);
    const chosen = own?.model ? parseModelId(own.model) : null;
    const first = (await keySvc.list(row.user_id))[0];
    const provider = chosen?.provider ?? first?.provider;
    const modelName = chosen?.model ?? (provider ? DEFAULT_MODELS[provider] : undefined);
    if (provider && modelName) {
      const creds = await keySvc.resolve(row.user_id, provider);
      const llm = await modelFactory.create({ provider, model: modelName, ...creds });
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), RUN_TIMEOUT_MS);
      try {
        const tools = scheduledRunTools(db, row.user_id, abort.signal);
        const result = await runAgentLoop({
          model: llm, tools, history: [new HumanMessage(row.prompt)], signal: abort.signal, maxSteps: MAX_STEPS,
          system: 'You are FlexCrew running a scheduled automation task with no one watching. Use tools when helpful, then finish with a concise, structured result.',
          hooks: { onDelta: () => undefined, onInterimText: () => undefined, onToolStart: () => undefined, onToolEnd: () => undefined },
        });
        output = result.exhausted ? 'The run stopped after using all its steps without finishing.' : result.text;
      } finally {
        clearTimeout(timer);
      }
    }
    if (!output) output = `Triggered "${row.name}" (no BYOK model configured for automated LLM output).`;
  } catch (err) {
    status = 'failed';
    output = err instanceof Error ? err.message : 'Scheduled run failed';
  }

  let webhookStatus: number | null = null;
  if (row.webhook_url) {
    try {
      await assertSafeModelUrl(row.webhook_url, env.ALLOW_PRIVATE_MODEL_HOSTS);
      const response = await createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS)(row.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'schedule.run', scheduleId: row.id, name: row.name, status, output: output.slice(0, 4000), ranAt: startedAt.toISOString() }),
        redirect: 'error',
      });
      webhookStatus = response.status;
    } catch {
      webhookStatus = 0;
    }
  }

  await db.query(
    `insert into public.schedule_runs (schedule_id, user_id, status, output, webhook_status, started_at, finished_at)
     values ($1, $2, $3, $4, $5, $6, now())`,
    [row.id, row.user_id, status, output.slice(0, 20_000), webhookStatus, startedAt.toISOString()],
  ).catch(() => undefined);

  return { status, output, webhookStatus };
}

/**
 * Distributed-safe background cron supervisor: polls once a minute and claims due schedules
 * atomically in Postgres so multi-instance API servers never double-fire.
 */
export class ScheduleSupervisor {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly container: Container, private readonly intervalMs = 60_000) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick().catch((err) => this.container.logger.error({ err }, 'schedules.tick_failed'));
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  async tick(now = new Date()): Promise<void> {
    const candidates = await this.container.db.query<ScheduleRow>(
      `select id, user_id, name, cron, prompt, webhook_url, last_run_at
         from public.schedules
        where enabled = true
          and (last_run_at is null or last_run_at < now() - interval '55 seconds')
        limit 50`,
    ).catch(() => []);

    for (const row of candidates) {
      if (!matchesCron(row.cron, now)) continue;
      // Atomic claim so only one instance executes this minute's trigger.
      const claimed = await this.container.db.query<ScheduleRow>(
        `update public.schedules
            set last_run_at = now(), updated_at = now()
          where id = $1
            and (last_run_at is null or last_run_at < now() - interval '55 seconds')
          returning id, user_id, name, cron, prompt, webhook_url, last_run_at`,
        [row.id],
      ).catch(() => []);
      if (claimed.length === 0) continue;
      void executeSchedule(this.container, claimed[0]).catch((err) =>
        this.container.logger.error({ err, scheduleId: row.id }, 'schedules.run_failed'),
      );
    }
  }
}
