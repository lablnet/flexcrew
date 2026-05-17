import { z } from 'zod';
import { CoreTool } from '../base.js';
import { financeContext } from '../../services/finance/context.js';
import type { FinanceProposal } from '../../types/finance.js';

const transactionSchema = z.object({
  date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Date must be YYYY-MM-DD'),
  description: z.string().min(1, 'Description is required').max(2000),
  category: z.string().min(1, 'Category is required').max(200),
  type: z.enum(['income', 'expense']),
  amount: z.number().int().positive('Amount must be positive integer minor units (e.g. 10000 = 100.00)'),
});

const budgetSchema = z.object({
  category: z.string().min(1, 'Category is required').max(200),
  amount: z.number().int().nonnegative('Budget amount must be non-negative integer minor units'),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM').optional(),
});

const scenarioSchema = z.object({
  name: z.string().min(1).max(120),
  startingCash: z.number().int(),
  monthlyIncome: z.number().int(),
  monthlyExpenses: z.number().int(),
  additionalMonthlyCost: z.number().int(),
  incomeChangePercent: z.number(),
  oneTimeCost: z.number().int(),
});

const schema = z.object({
  type: z.enum(['add_transaction', 'update_budget', 'add_scenario', 'rename_workspace']),
  description: z.string().min(1).describe('Human-readable explanation of what this proposal changes and why'),
  transaction: transactionSchema.optional().describe('Details for adding a transaction'),
  budget: budgetSchema.optional().describe('Details for adding or updating a category budget limit'),
  scenario: scenarioSchema.optional().describe('Assumptions for a new runway/growth scenario'),
  workspaceName: z.string().min(1).max(120).optional().describe('New name for workspace'),
});

/**
 * Propose financial edits (transactions, budgets, scenarios, or workspace settings)
 * for interactive user review and approval in the chat.
 */
export class FinanceProposeEditTool extends CoreTool<typeof schema> {
  name = 'finance_propose_edit';
  description =
    'Propose a financial edit (add a transaction, update category budget, add a scenario, or rename workspace) for user approval in the chat. Validates against current workspace limits. The user sees an interactive Approve / Deny card in chat to apply the change directly to their workspace draft.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const workspace = financeContext();
    const proposalId = `prop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (input.type === 'add_transaction' && !input.transaction) {
      throw new Error('Supply transaction details (date, description, category, type, amount in minor units).');
    }
    if (input.type === 'update_budget' && !input.budget) {
      throw new Error('Supply budget details (category, amount in minor units).');
    }
    if (input.type === 'add_scenario' && !input.scenario) {
      throw new Error('Supply scenario assumptions.');
    }
    if (input.type === 'rename_workspace' && !input.workspaceName) {
      throw new Error('Supply new workspace name.');
    }

    const proposal: FinanceProposal = {
      id: proposalId,
      type: input.type,
      description: input.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      transaction: input.transaction,
      budget: input.budget,
      scenario: input.scenario ? { ...input.scenario, id: `scen_${Date.now()}` } : undefined,
      workspaceName: input.workspaceName,
    };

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
      message: `Proposed ${input.type.replace(/_/g, ' ')}: "${input.description}". The user can review, approve, or reject this change in chat.`,
    });
  }
}

