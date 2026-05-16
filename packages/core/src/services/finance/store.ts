import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { FINANCE_CURRENCIES } from './analysis.js';
import { evaluateScenario, validateFinanceTotals } from './planning.js';
import type { FinanceWorkspace, FinanceWorkspaceInput, FinanceWorkspaceSummary } from '../../types/finance.js';

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Invalid date');
const scenario = z.object({
  id: z.string().uuid(), name: z.string().trim().min(1).max(120),
  startingCash: money, monthlyIncome: money, monthlyExpenses: money,
  additionalMonthlyCost: money, oneTimeCost: money,
  incomeChangePercent: z.number().min(-100).max(1000),
});
const inputSchema = z.object({
  name: z.string().trim().min(1).max(120), source: z.string().max(300),
  data: z.object({ currency: z.enum(FINANCE_CURRENCIES),
    records: z.array(z.object({ sourceRow: z.number().int().min(2), date,
      description: z.string().max(2000), category: z.string().min(1).max(200),
      type: z.enum(['income', 'expense']), amount: money.min(1), })).min(1).max(20000),
    duplicateRows: z.array(z.number().int().min(2)).max(20000),
  }),
  budgets: z.array(z.object({ month, category: z.string().trim().min(1).max(200), amount: money })).max(2000),
  scenarios: z.array(scenario).max(50),
});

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
    return fs.readdirSync(this.root).filter((name) => /^[0-9a-f-]{36}\.json$/i.test(name)).map((name) => {
      const value = this.load(name.slice(0, -5));
      return { id: value.id, name: value.name, revision: value.revision, updatedAt: value.updatedAt, currency: value.data.currency, recordCount: value.data.records.length };
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Validate before touching disk; a failed replacement leaves the existing workspace intact. */
  save(input: FinanceWorkspaceInput): FinanceWorkspace {
    const parsed = inputSchema.parse(input);
    validateFinanceTotals(parsed.data.records);
    if (new Set(parsed.data.records.map((record) => record.sourceRow)).size !== parsed.data.records.length) throw new Error('Source row IDs must be unique.');
    if (new Set(parsed.budgets.map((budget) => `${budget.month}\0${budget.category}`)).size !== parsed.budgets.length) throw new Error('Only one budget per category and month.');
    if (new Set(parsed.scenarios.map((value) => value.id)).size !== parsed.scenarios.length) throw new Error('Scenario IDs must be unique.');
    parsed.scenarios.forEach(evaluateScenario);
    const id = input.id ?? randomUUID();
    const target = this.file(id);
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    // Prevent simultaneous writers in separate app instances from passing the same revision check.
    const lock = `${target}.lock`;
    let lockFd: number;
    try { lockFd = fs.openSync(lock, 'wx', 0o600); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Workspace is being saved by another process. Retry shortly.');
      throw error;
    }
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
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      fs.closeSync(lockFd);
      fs.unlinkSync(lock);
    }
  }
}

export function getFinanceStore(): FinanceStore { return new FinanceStore(); }
