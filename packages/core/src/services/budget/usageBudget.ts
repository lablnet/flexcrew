/**
 * Spending limits for chats: optional caps per chat and per day, in tokens or in estimated cost.
 * Pure rules plus `BudgetGate`, which holds a chat before its next model call once a cap is
 * reached and lets it go on when the user resumes or raises the limit. Nothing is dropped while a
 * chat is held: the turn simply waits.
 */

export interface UsageTotals {
  tokens: number;
  usd: number;
}

/** A limit of 0, null or undefined means "no limit". */
export interface UsageLimits {
  sessionTokens?: number | null;
  sessionUsd?: number | null;
  dayTokens?: number | null;
  dayUsd?: number | null;
}

export type BudgetKey = 'sessionTokens' | 'sessionUsd' | 'dayTokens' | 'dayUsd';

export interface BudgetBreach {
  key: BudgetKey;
  period: 'session' | 'day';
  unit: 'tokens' | 'usd';
  /** The limit from Settings. */
  limit: number;
  used: number;
}

/** Extra room the user granted with Resume, per limit. */
export type BudgetAllowance = Partial<Record<BudgetKey, number>>;

const KEYS: ReadonlyArray<{ key: BudgetKey; period: 'session' | 'day'; unit: 'tokens' | 'usd' }> = [
  { key: 'sessionTokens', period: 'session', unit: 'tokens' },
  { key: 'sessionUsd', period: 'session', unit: 'usd' },
  { key: 'dayTokens', period: 'day', unit: 'tokens' },
  { key: 'dayUsd', period: 'day', unit: 'usd' },
];

export const ZERO_USAGE: UsageTotals = { tokens: 0, usd: 0 };

const positive = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/** The first limit that is reached, in a fixed order, or null when the chat may continue. */
export function findBudgetBreach(limits: UsageLimits, session: UsageTotals, day: UsageTotals, allowance: BudgetAllowance = {}): BudgetBreach | null {
  for (const { key, period, unit } of KEYS) {
    const limit = positive(limits[key]);
    if (limit === null) continue;
    const used = (period === 'session' ? session : day)[unit];
    if (used >= limit + (allowance[key] ?? 0)) return { key, period, unit, limit, used };
  }
  return null;
}

/** The tighter of the Settings chat limit and a cap of the chat's own, in dollars (an unattended run). */
export function withCostCap(limits: UsageLimits, cap: number | undefined): UsageLimits {
  if (!cap || cap <= 0) return limits;
  const own = limits.sessionUsd && limits.sessionUsd > 0 ? Math.min(limits.sessionUsd, cap) : cap;
  return { ...limits, sessionUsd: own };
}

/**
 * The allowance after Resume: the reached limit gets one more full limit of room (repeatedly, if
 * usage is already far past it), so a resumed chat stops again instead of running without bound.
 */
export function allowanceAfterResume(allowance: BudgetAllowance, breach: BudgetBreach): BudgetAllowance {
  let extra = allowance[breach.key] ?? 0;
  do extra += breach.limit; while (breach.used >= breach.limit + extra);
  return { ...allowance, [breach.key]: extra };
}

/**
 * The new limit when the user chooses "Raise limit": doubled until it is above what has been
 * used. Token limits stay whole numbers, cost limits whole cents.
 */
export function raisedLimit(breach: BudgetBreach): number {
  let next = breach.limit;
  do next *= 2; while (next <= breach.used);
  return breach.unit === 'tokens' ? Math.ceil(next) : Math.ceil(next * 100) / 100;
}

const formatTokens = (value: number) => Math.round(value).toLocaleString('en-US');
/** An estimated cost in dollars, to the cent. */
export const formatUsd = (value: number) => `$${value.toFixed(2)}`;

/** One sentence for the user about a reached limit. */
/** The limit a breach reached, as the user set it ("50,000 tokens", "$5.00"). */
export function breachedLimit(breach: BudgetBreach): string {
  return breach.unit === 'tokens' ? `${formatTokens(breach.limit)} tokens` : formatUsd(breach.limit);
}

export function describeBudgetBreach(breach: BudgetBreach): string {
  const amount = breachedLimit(breach);
  return breach.period === 'session'
    ? `This chat reached its limit of ${amount}. It is paused before the next step.`
    : `Today's limit of ${amount} is reached. This chat is paused before the next step.`;
}

/** Short usage text for a sidebar row or `/context`. */
export function formatUsage(usage: UsageTotals): string {
  return `${formatTokens(usage.tokens)} tokens · about ${formatUsd(usage.usd)}`;
}

/** Accept only well-formed totals (card data and stored files are untrusted). */
export function parseUsageTotals(value: unknown): UsageTotals | null {
  const raw = value as Partial<UsageTotals> | null;
  if (!raw || typeof raw !== 'object') return null;
  const { tokens, usd } = raw;
  if (typeof tokens !== 'number' || typeof usd !== 'number' || !Number.isFinite(tokens) || !Number.isFinite(usd) || tokens < 0 || usd < 0) return null;
  return { tokens, usd };
}

export function addUsage(a: UsageTotals, b: UsageTotals): UsageTotals {
  return { tokens: a.tokens + b.tokens, usd: a.usd + b.usd };
}

export interface BudgetGateDeps {
  limits(): UsageLimits;
  sessionUsage(): UsageTotals;
  dayUsage(): UsageTotals;
  /** Told when the chat becomes paused (with the reason) and when it continues (null). */
  onChange?(paused: BudgetBreach | null): void;
}

/** Holds one chat at a reached limit. One gate per chat; the day totals are shared through `deps`. */
export class BudgetGate {
  private allowance: BudgetAllowance = {};
  private breach: BudgetBreach | null = null;
  private waiters = new Set<() => void>();

  constructor(private readonly deps: BudgetGateDeps) {}

  /** Why the chat is paused, or null. */
  get paused(): BudgetBreach | null {
    return this.breach;
  }

  /**
   * Called before every model call. Returns at once while the chat is within its limits; otherwise
   * waits until `resume()` or a raised limit lets it go on. Rejects when `signal` aborts (Stop).
   */
  async beforeModelCall(signal?: AbortSignal): Promise<void> {
    for (;;) {
      if (signal?.aborted) throw new Error('Interrupted');
      const breach = this.evaluate();
      if (!breach) return;
      await this.wait(signal);
    }
  }

  /** The user chose to continue past the limit that paused this chat. */
  resume(): void {
    if (!this.breach) return;
    this.allowance = allowanceAfterResume(this.allowance, this.breach);
    this.recheck();
  }

  /** Re-evaluate after limits changed in Settings or usage was reset (a new day). */
  recheck(): void {
    if (this.evaluate()) return;
    const waiting = [...this.waiters];
    this.waiters.clear();
    waiting.forEach(wake => wake());
  }

  private evaluate(): BudgetBreach | null {
    const breach = findBudgetBreach(this.deps.limits(), this.deps.sessionUsage(), this.deps.dayUsage(), this.allowance);
    const changed = (breach?.key ?? null) !== (this.breach?.key ?? null);
    this.breach = breach;
    if (changed) this.deps.onChange?.(breach);
    return breach;
  }

  private wait(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const wake = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        this.waiters.delete(wake);
        reject(new Error('Interrupted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.add(wake);
    });
  }
}
