import { z } from 'zod';
import { CoreTool } from '../base.js';
import { financeContext } from '../../services/finance/context.js';
import { expenseChanges, summarizeCash } from '../../services/finance/analysis.js';
import { compareBudgets, evaluateScenario } from '../../services/finance/planning.js';
import { workspaceHoldings } from '../../services/finance/edits.js';

const schema = z.object({
  operation: z.enum(['summary', 'transactions', 'budgets', 'scenarios', 'scenario', 'holdings']),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  category: z.string().optional(),
  type: z.enum(['income', 'expense']).optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  scenario: z.object({ name: z.string(), startingCash: z.number().int(), monthlyIncome: z.number().int(), monthlyExpenses: z.number().int(), additionalMonthlyCost: z.number().int(), incomeChangePercent: z.number(), oneTimeCost: z.number().int() }).optional(),
});

/** Read-only, session-scoped numerical evidence for Finance answers. */
export class FinanceAnalyzeTool extends CoreTool<typeof schema> {
  name = 'finance_analyze';
  description = 'Analyze the saved Finance workspace bound to this turn. Operations: summary (monthly totals and category changes), transactions (filtered totals and paginated source rows), budgets (variance with source rows), scenarios (saved assumptions/results), scenario (calculate proposed assumptions), holdings (saved investment holdings with their ids, quantities and cost basis; use finance_market portfolio for their current value). All monetary inputs/outputs are integer minor units: 100 = 1.00 currency units. Never writes data. Use transactions to obtain evidence before citing rows.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const workspace = financeContext();
    const { records } = workspace.data;
    const months = summarizeCash(records);
    const month = input.month ?? months.at(-1)?.month ?? '';
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 50;
    let result: unknown;
    switch (input.operation) {
      case 'summary': {
        const changes = expenseChanges(records, month);
        result = { months: months.slice(-24), totalPeriods: months.length, selectedMonth: months.find((value) => value.month === month) ?? null,
          expenseChanges: changes?.slice(offset, offset + limit) ?? null, expenseCategoryCount: changes?.length ?? 0, offset, comparedMonth: month,
          duplicateRows: workspace.data.duplicateRows,
          formulas: { net: 'income - expenses', expenseChange: 'current month category expenses - previous calendar month category expenses' } };
        break;
      }
      case 'transactions': {
        const filtered = records.filter((record) => (!input.month || record.date.startsWith(input.month)) && (!input.category || record.category === input.category) && (!input.type || record.type === input.type));
        const totals = summarizeCash(filtered);
        const income = totals.reduce((sum, value) => sum + value.income, 0);
        const expenses = totals.reduce((sum, value) => sum + value.expenses, 0);
        result = { month: input.month ?? null, totalRecords: filtered.length, aggregate: { income, expenses, net: income - expenses }, monthlyTotals: totals.slice(-24), totalPeriods: totals.length, offset, records: filtered.slice(offset, offset + limit) };
        break;
      }
      case 'budgets': {
        const categories = compareBudgets(records, workspace.budgets, month);
        result = { month, categories: categories.slice(offset, offset + limit).map((value) => ({ ...value, sourceRows: value.sourceRows.slice(0, 100), sourceRowCount: value.sourceRows.length })), totalCategories: categories.length, offset, formula: 'variance = actual expenses - category budget; positive means over budget' };
        break;
      }
      case 'holdings': {
        const holdings = workspaceHoldings(workspace);
        result = { totalHoldings: holdings.length, offset, holdings: holdings.slice(offset, offset + limit), note: 'costBasis is total paid in minor units of the holding currency; absent means unknown.' };
        break;
      }
      case 'scenarios': result = workspace.scenarios.map((scenario) => ({ assumptions: scenario, result: evaluateScenario(scenario) })); break;
      case 'scenario':
        if (!input.scenario) throw new Error('Supply scenario assumptions in minor units.');
        result = { assumptions: input.scenario, result: evaluateScenario({ ...input.scenario, id: 'proposed' }), saved: false };
        break;
    }
    return JSON.stringify({ operation: input.operation, workspace: { id: workspace.id, revision: workspace.revision, name: workspace.name, source: workspace.source, currency: workspace.data.currency }, units: 'integer minor units (100 = 1.00)', sourceCitation: 'Cite source name + sourceRow from transactions. Budget limits and scenario assumptions are user inputs, not observed transactions.', result });
  }
}
