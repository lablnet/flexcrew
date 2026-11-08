import type { Container } from '../../../core/container.js';
import { createGuardedFetch } from '../../../lib/llm/guardedFetch.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';
import { extractRows, KEPT_RUNS_PER_TEMPLATE, MAX_PAGE_BYTES, type TemplateField } from './extraction.js';

export interface TemplateRow {
  id: string; user_id: string; name: string; url: string; row_selector: string; fields: TemplateField[]; interval_hours: number | null;
}

export interface RunOutcome { status: 'ok' | 'empty' | 'failed'; message: string; datasetId?: string }

/** Fetches the page (public addresses only), extracts rows, and saves them as a new dataset of that template. */
export async function runTemplate(container: Container, template: TemplateRow): Promise<RunOutcome> {
  const { db, env } = container;
  let outcome: RunOutcome;
  try {
    await assertSafeModelUrl(template.url, env.ALLOW_PRIVATE_MODEL_HOSTS);
    const response = await createGuardedFetch(env.ALLOW_PRIVATE_MODEL_HOSTS)(template.url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FlexCrewBot/1.0)', Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`The page answered ${response.status}`);
    const html = (await response.text()).slice(0, MAX_PAGE_BYTES);
    const extracted = extractRows(html, template.row_selector, template.fields, template.url);
    if (!extracted.rows.length) {
      outcome = { status: 'empty', message: 'The selectors found no rows. The page may build its content in the browser, or its layout changed.' };
    } else {
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const [row] = await db.query<{ id: string }>(
        `insert into public.datasets (user_id, name, description, columns_json, rows_json, template_id) values ($1, $2, $3, $4::jsonb, $5::jsonb, $6) returning id`,
        [template.user_id, `${template.name} · ${stamp}`.slice(0, 200), `Extracted from ${template.url}`.slice(0, 1000), JSON.stringify(extracted.columns), JSON.stringify(extracted.rows), template.id]);
      // Scheduled runs would otherwise pile up forever: keep the newest few per template.
      await db.query(
        `delete from public.datasets where template_id = $1 and user_id = $2 and id in (
           select id from public.datasets where template_id = $1 and user_id = $2 order by created_at desc offset $3)`,
        [template.id, template.user_id, KEPT_RUNS_PER_TEMPLATE]);
      outcome = { status: 'ok', message: `Saved ${extracted.rows.length} rows`, datasetId: row?.id };
    }
  } catch (error) {
    outcome = { status: 'failed', message: error instanceof Error ? error.message.slice(0, 300) : 'Extraction failed' };
  }
  await db.query(
    `update public.datahub_templates set last_run_at = now(), last_status = $3,
            next_run_at = case when interval_hours is null then null else now() + make_interval(hours => interval_hours) end
      where id = $1 and user_id = $2`,
    [template.id, template.user_id, `${outcome.status}: ${outcome.message}`.slice(0, 300)]);
  return outcome;
}

/** Runs templates whose time has come. Each is claimed atomically (its next run moves forward first), so one instance runs it. */
export class TemplateSupervisor {
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private readonly container: Container, private readonly intervalMs = 60_000) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick().catch((err) => this.container.logger.error({ err }, 'datahub.tick_failed')), this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }

  async tick(): Promise<void> {
    const claimed = await this.container.db.query<TemplateRow>(
      `update public.datahub_templates set next_run_at = now() + make_interval(hours => interval_hours)
        where id in (select id from public.datahub_templates where interval_hours is not null and next_run_at <= now() order by next_run_at limit 5 for update skip locked)
        returning id, user_id, name, url, row_selector, fields, interval_hours`);
    for (const template of claimed) await runTemplate(this.container, template);
  }
}
