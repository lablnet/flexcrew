import { z } from 'zod';
import { CoreTool } from '../base.js';
import { financeContext } from '../../services/finance/context.js';
import { applyFinanceProposal, latestFinanceMonth, normalizeHolding, normalizeTransaction, workspaceHoldings } from '../../services/finance/edits.js';
import { MONTH_PATTERN } from '../../services/finance/validation.js';
import type { FinanceProposal } from '../../types/finance.js';

const transactionSchema = z.object({
  date: z.string().describe('YYYY-MM-DD'),
  description: z.string().max(2000).describe('May be empty only when correcting an imported row that had no description'),
  category: z.string().min(1, 'Category is required').max(200),
  type: z.enum(['income', 'expense']),
  amount: z.number().int().positive('Amount must be positive integer minor units (e.g. 10000 = 100.00)'),
});

const budgetSchema = z.object({
  category: z.string().min(1, 'Category is required').max(200),
  amount: z.number().int().nonnegative('Budget amount must be non-negative integer minor units'),
  month: z.string().regex(MONTH_PATTERN, 'Month must be YYYY-MM').optional().describe('Defaults to the latest month with transactions'),
});

const money = z.number().int().nonnegative();
const scenarioSchema = z.object({
  name: z.string().min(1).max(120),
  startingCash: money,
  monthlyIncome: money,
  monthlyExpenses: money,
  additionalMonthlyCost: money,
  incomeChangePercent: z.number().min(-100).max(1000),
  oneTimeCost: money,
});

const holdingSchema = z.object({
  symbol: z.string().min(1).max(24).describe('Ticker symbol, e.g. AAPL'),
  name: z.string().max(120).optional().describe('Optional label'),
  quantity: z.string().min(1).max(30).describe('Units held as a decimal string, e.g. "10" or "0.5"'),
  currency: z.string().length(3).describe('Currency the symbol trades in'),
  costBasis: z.number().int().nonnegative().optional().describe('Total amount paid in minor units of that currency; omit when unknown'),
  acquiredOn: z.string().optional().describe('YYYY-MM-DD'),
});

const schema = z.object({
  type: z.enum(['add_transaction', 'update_transaction', 'delete_transaction', 'update_budget', 'add_scenario', 'rename_workspace', 'add_holding', 'update_holding', 'remove_holding']),
  description: z.string().min(1).describe('Human-readable explanation of what this proposal changes and why'),
  sourceRow: z.number().int().min(2).optional().describe('Existing row to change for update_transaction / delete_transaction (from finance_analyze transactions)'),
  transaction: transactionSchema.optional().describe('Full transaction for add_transaction, or the corrected full transaction for update_transaction'),
  budget: budgetSchema.optional().describe('Details for adding or updating a category budget limit'),
  scenario: scenarioSchema.optional().describe('Assumptions for a new runway/growth scenario, all money in minor units'),
  workspaceName: z.string().min(1).max(120).optional().describe('New name for workspace'),
  holdingId: z.string().optional().describe('Existing holding id for update_holding / remove_holding (from finance_analyze holdings)'),
  holding: holdingSchema.optional().describe('Full holding for add_holding, or the corrected full holding for update_holding'),
});

/**
 * Propose financial edits for interactive user review in the chat.
 *
 * The tool never writes data. It dry-runs the change against the bound saved revision
 * with the same edit service the UI uses, so only proposals that can actually be
 * applied and saved are shown to the user.
 */
export class FinanceProposeEditTool extends CoreTool<typeof schema> {
  name = 'finance_propose_edit';
  description =
    'Propose a Finance workspace edit for user approval: add_transaction, update_transaction (correct an existing sourceRow; send the full corrected transaction), delete_transaction (remove a sourceRow), update_budget (category limit for a month), add_scenario, rename_workspace, add_holding, update_holding (correct a holdingId; send the full corrected holding) or remove_holding. Money is integer minor units (100 = 1.00); holding quantities are decimal strings. The change is validated against the saved workspace and shown as an Approve / Deny card; nothing is applied until the user approves and saves.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const workspace = financeContext();
    const needsRow = input.type === 'update_transaction' || input.type === 'delete_transaction';
    if (needsRow && input.sourceRow === undefined) throw new Error('Supply sourceRow of the existing transaction (from finance_analyze transactions).');
    if ((input.type === 'add_transaction' || input.type === 'update_transaction') && !input.transaction) {
      throw new Error('Supply transaction details (date, description, category, type, amount in minor units).');
    }
    if (input.type === 'update_budget' && !input.budget) throw new Error('Supply budget details (category, amount in minor units).');
    if (input.type === 'add_scenario' && !input.scenario) throw new Error('Supply scenario assumptions.');
    if (input.type === 'rename_workspace' && !input.workspaceName) throw new Error('Supply new workspace name.');
    const needsHolding = input.type === 'update_holding' || input.type === 'remove_holding';
    if (needsHolding && !input.holdingId) throw new Error('Supply holdingId of the existing holding (from finance_analyze holdings).');
    if ((input.type === 'add_holding' || input.type === 'update_holding') && !input.holding) {
      throw new Error('Supply holding details (symbol, quantity, currency, and costBasis in minor units when known).');
    }

    const previousRecord = needsRow ? workspace.data.records.find((record) => record.sourceRow === input.sourceRow) : undefined;
    const previousHolding = needsHolding ? workspaceHoldings(workspace).find((holding) => holding.id === input.holdingId) : undefined;
    const budgetMonth = input.type === 'update_budget' && input.budget ? input.budget.month ?? latestFinanceMonth(workspace.data.records) ?? undefined : undefined;

    const proposal: FinanceProposal = {
      id: `prop_${globalThis.crypto.randomUUID()}`,
      type: input.type,
      description: input.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      workspaceId: workspace.id,
      revision: workspace.revision,
      sourceRow: needsRow ? input.sourceRow : undefined,
      previous: previousRecord ? { date: previousRecord.date, description: previousRecord.description, category: previousRecord.category, type: previousRecord.type, amount: previousRecord.amount } : undefined,
      // Only the payload that belongs to this proposal type is kept, normalized (trimmed, validated)
      // exactly as it will be applied, so the card shows what approval will really do.
      transaction: input.type === 'add_transaction' || input.type === 'update_transaction' ? normalizeTransaction(input.transaction!) : undefined,
      budget: input.type === 'update_budget' ? { ...input.budget!, category: input.budget!.category.trim(), month: budgetMonth } : undefined,
      scenario: input.type === 'add_scenario' ? { ...input.scenario!, name: input.scenario!.name.trim(), id: globalThis.crypto.randomUUID() } : undefined,
      workspaceName: input.type === 'rename_workspace' ? input.workspaceName!.trim() : undefined,
      holdingId: needsHolding ? input.holdingId : undefined,
      previousHolding: previousHolding ? normalizeHolding(previousHolding) : undefined,
      holding: input.type === 'add_holding' || input.type === 'update_holding' ? normalizeHolding({ ...input.holding!, name: input.holding!.name ?? '' }) : undefined,
    };

    // Throws a readable reason (missing row, invalid date, impossible scenario…) for the model to correct.
    applyFinanceProposal(workspace, proposal);

    return JSON.stringify({
      status: 'pending_approval',
      proposalId: proposal.id,
      requiresApproval: true,
      proposal,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        currency: workspace.data.currency,
        revision: workspace.revision,
      },
      message: `Proposed ${input.type.replace(/_/g, ' ')}: "${input.description}". The user can review, approve, or reject this change in chat. It is not applied yet.`,
    });
  }
}
