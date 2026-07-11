import * as fs from 'node:fs';
import * as path from 'node:path';
import { ZERO_USAGE, addUsage, type UsageTotals } from './usageBudget.js';

/** Days of history kept on disk. */
const KEEP_DAYS = 35;

/** Local calendar day as `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function clean(raw: unknown): Record<string, UsageTotals> {
  const days: Record<string, UsageTotals> = {};
  if (!raw || typeof raw !== 'object') return days;
  for (const [day, value] of Object.entries(raw as Record<string, unknown>)) {
    const usage = value as Partial<UsageTotals> | null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !usage) continue;
    const tokens = Number(usage.tokens);
    const usd = Number(usage.usd);
    if (Number.isFinite(tokens) && tokens >= 0 && Number.isFinite(usd) && usd >= 0) days[day] = { tokens, usd };
  }
  return days;
}

/**
 * Usage per calendar day, shared by every chat of a host and kept across restarts (so "per day"
 * cannot be reset by restarting the app). A corrupt or missing file counts as no usage.
 */
export class DailyUsageStore {
  private days: Record<string, UsageTotals>;

  constructor(private readonly file: string, private readonly now: () => Date = () => new Date()) {
    this.days = this.read();
  }

  today(): UsageTotals {
    return this.days[dayKey(this.now())] ?? ZERO_USAGE;
  }

  add(usage: UsageTotals): UsageTotals {
    if (!(usage.tokens > 0) && !(usage.usd > 0)) return this.today();
    const key = dayKey(this.now());
    this.days[key] = addUsage(this.days[key] ?? ZERO_USAGE, { tokens: Math.max(0, usage.tokens), usd: Math.max(0, usage.usd) });
    this.prune();
    this.write();
    return this.days[key]!;
  }

  private prune(): void {
    const keep = Object.keys(this.days).sort().slice(-KEEP_DAYS);
    this.days = Object.fromEntries(keep.map(day => [day, this.days[day]!]));
  }

  private read(): Record<string, UsageTotals> {
    try {
      return clean(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {
      return {};
    }
  }

  private write(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const temporary = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(this.days));
      fs.renameSync(temporary, this.file);
    } catch {
      // Usage tracking must never break a turn; the totals stay correct in memory.
    }
  }
}
