import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { FINANCE_CURRENCIES } from './analysis.js';
import { evaluateScenario, validateFinanceTotals } from './planning.js';
import { FINANCE_MAX_BUDGETS, FINANCE_MAX_HOLDINGS, FINANCE_MAX_RECORDS, FINANCE_MAX_SCENARIOS, isCalendarDate, MONTH_PATTERN } from './validation.js';
import { normalizeHolding, sameHolding } from './edits.js';
import type { FinanceWorkspace, FinanceWorkspaceInput, FinanceWorkspaceSummary } from '../../types/finance.js';

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const month = z.string().regex(MONTH_PATTERN);
const date = z.string().refine(isCalendarDate, 'Invalid date');
const scenario = z.object({
  id: z.string().uuid(), name: z.string().trim().min(1).max(120),
  startingCash: money, monthlyIncome: money, monthlyExpenses: money,
  additionalMonthlyCost: money, oneTimeCost: money,
  incomeChangePercent: z.number().min(-100).max(1000),
});
/** A transaction converted from another currency on import: its original amount and the rate used. */
const original = z.object({
  amount: money.min(1), currency: z.enum(FINANCE_CURRENCIES),
  rate: z.string().regex(/^\d{1,15}(\.\d{1,10})?$/), rateDate: date, source: z.string().min(1).max(40),
});
const holding = z.object({
  id: z.string().uuid(), symbol: z.string().min(1).max(20), name: z.string().max(120),
  quantity: z.string().min(1).max(30), currency: z.enum(FINANCE_CURRENCIES),
  costBasis: money.optional(), acquiredOn: date.optional(),
});
const inputSchema = z.object({
  name: z.string().trim().min(1).max(120), source: z.string().max(300),
  data: z.object({ currency: z.enum(FINANCE_CURRENCIES),
    records: z.array(z.object({ sourceRow: z.number().int().min(2), date,
      description: z.string().max(2000), category: z.string().min(1).max(200),
      type: z.enum(['income', 'expense']), amount: money.min(1), original: original.optional() })).min(1).max(FINANCE_MAX_RECORDS),
    duplicateRows: z.array(z.number().int().min(2)).max(FINANCE_MAX_RECORDS),
    nextSourceRow: z.number().int().min(3).max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  budgets: z.array(z.object({ month, category: z.string().trim().min(1).max(200), amount: money })).max(FINANCE_MAX_BUDGETS),
  scenarios: z.array(scenario).max(FINANCE_MAX_SCENARIOS),
  // Optional so workspaces saved before holdings existed still load unchanged.
  holdings: z.array(holding).max(FINANCE_MAX_HOLDINGS).optional(),
});

/** How long a lock file may exist before it is treated as left behind by a crashed process. */
const STALE_LOCK_MS = 60_000;

/** Atomic per-workspace documents, with optimistic revisions and an exclusive writer lock. */
export class FinanceStore {
  constructor(private readonly root = path.join(getFlexCrewHome(), 'finance', 'workspaces')) {}

  private file(id: string): string {
    if (!z.string().uuid().safeParse(id).success) throw new Error('Invalid Finance workspace ID.');
    return path.join(this.root, `${id}.json`);
  }

  load(id: string): FinanceWorkspace {
    const raw = JSON.parse(fs.readFileSync(this.file(id), 'utf8'));
    const data = inputSchema.parse(raw);
    if (raw.id !== id || !Number.isSafeInteger(raw.revision) || raw.revision < 1) throw new Error('Invalid saved Finance workspace.');
    return { ...data, id, revision: raw.revision, updatedAt: z.string().datetime().parse(raw.updatedAt) };
  }

  list(): FinanceWorkspaceSummary[] {
    if (!fs.existsSync(this.root)) return [];
    const summaries: FinanceWorkspaceSummary[] = [];
    for (const name of fs.readdirSync(this.root).filter((entry) => /^[0-9a-f-]{36}\.json$/i.test(entry))) {
      try {
        const value = this.load(name.slice(0, -5));
        summaries.push({ id: value.id, name: value.name, revision: value.revision, updatedAt: value.updatedAt, currency: value.data.currency, recordCount: value.data.records.length });
      } catch (error) {
        // One unreadable file must not hide every other workspace; it stays on disk untouched.
        console.warn(`Skipping unreadable Finance workspace ${name}: ${(error as Error).message}`);
      }
    }
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Validate before touching disk; a failed replacement leaves the existing workspace intact. */
  save(input: FinanceWorkspaceInput): FinanceWorkspace {
    const parsed = inputSchema.parse(input);
    validateFinanceTotals(parsed.data.records);
    if (new Set(parsed.data.records.map((record) => record.sourceRow)).size !== parsed.data.records.length) throw new Error('Source row IDs must be unique.');
    // A conversion record must describe a real conversion: another currency and a positive rate.
    for (const record of parsed.data.records) {
      if (record.original && (record.original.currency === parsed.data.currency || !/[1-9]/.test(record.original.rate))) throw new Error(`Row ${record.sourceRow}: invalid currency conversion record.`);
    }
    const highestRow = parsed.data.records.reduce((max, record) => Math.max(max, record.sourceRow), 0);
    if (parsed.data.nextSourceRow !== undefined && parsed.data.nextSourceRow <= highestRow) throw new Error('Next row ID must follow the existing rows.');
    if (new Set(parsed.budgets.map((budget) => `${budget.month}\0${budget.category}`)).size !== parsed.budgets.length) throw new Error('Only one budget per category and month.');
    if (new Set(parsed.scenarios.map((value) => value.id)).size !== parsed.scenarios.length) throw new Error('Scenario IDs must be unique.');
    parsed.scenarios.forEach(evaluateScenario);
    const holdings = parsed.holdings ?? [];
    // The same rules as the edit service: a holding that is not already canonical was not made by it.
    for (const value of holdings) {
      if (!sameHolding(value, normalizeHolding(value))) throw new Error(`Holding ${value.symbol} is not valid.`);
    }
    if (new Set(holdings.map((value) => value.id)).size !== holdings.length) throw new Error('Holding IDs must be unique.');
    if (new Set(holdings.map((value) => value.symbol)).size !== holdings.length) throw new Error('Only one holding per symbol.');
    const id = input.id ?? randomUUID();
    const target = this.file(id);
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    const lockFd = this.acquireLock(target);
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      const existing = fs.existsSync(target) ? this.load(id) : null;
      if (input.id && !existing) throw new Error('Workspace no longer exists.');
      if (existing && input.revision !== existing.revision) throw new Error('Workspace changed. Reload before saving.');
      const result: FinanceWorkspace = { ...parsed, id, revision: (existing?.revision ?? 0) + 1, updatedAt: new Date().toISOString() };
      fs.writeFileSync(temporary, JSON.stringify(result), { mode: 0o600, flag: 'wx' });
      fs.renameSync(temporary, target);
      return result;
    } finally {
      // A failed temp-file cleanup must never leave the workspace locked.
      try {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      } finally {
        this.releaseLock(target, lockFd);
      }
    }
  }

  /**
   * Permanently remove a saved workspace. The caller must pass the revision it showed the
   * user, so a workspace changed elsewhere since then is never deleted by mistake.
   */
  delete(id: string, revision: number): void {
    const target = this.file(id);
    if (!fs.existsSync(target)) throw new Error('Workspace no longer exists.');
    const lockFd = this.acquireLock(target, 'deleted');
    try {
      // Checked again under the lock: another window may have deleted it since the check above.
      if (!fs.existsSync(target)) throw new Error('Workspace no longer exists.');
      if (this.load(id).revision !== revision) throw new Error('Workspace changed. Reload before deleting.');
      fs.unlinkSync(target);
    } finally {
      this.releaseLock(target, lockFd);
    }
  }

  /**
   * Prevent simultaneous writers in separate app instances from passing the same revision check.
   * A lock older than STALE_LOCK_MS belongs to a crashed process and is replaced once.
   */
  private acquireLock(target: string, action: 'saved' | 'deleted' = 'saved'): number {
    const lock = `${target}.lock`;
    for (let attempt = 0; ; attempt++) {
      try { return fs.openSync(lock, 'wx', 0o600); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        if (attempt === 0 && this.removeStaleLock(lock)) continue;
        throw new Error(`Workspace is being changed by another FlexCrew window, so it could not be ${action}. Retry shortly; if this persists after closing other windows, remove the leftover ${path.basename(target)}.lock file.`);
      }
    }
  }

  /** Removes a lock left behind by a crash. Returns true when the caller should try to lock again. */
  private removeStaleLock(lock: string): boolean {
    try {
      if (Date.now() - fs.statSync(lock).mtimeMs < STALE_LOCK_MS) return false;
      fs.unlinkSync(lock);
      return true;
    } catch (error) {
      // The lock vanished on its own (its owner finished): simply try again.
      return (error as NodeJS.ErrnoException).code === 'ENOENT';
    }
  }

  /** Always removes the lock file, even if closing its descriptor fails; a missing lock is not an error. */
  private releaseLock(target: string, fd: number): void {
    try {
      fs.closeSync(fd);
    } finally {
      try {
        fs.unlinkSync(`${target}.lock`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  }
}

export function getFinanceStore(): FinanceStore { return new FinanceStore(); }
