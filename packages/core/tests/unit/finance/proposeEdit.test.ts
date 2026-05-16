import { describe, expect, it } from 'vitest';
import { FinanceProposeEditTool } from '../../../src/tools/finance/proposeEdit.js';
import { withFinanceContext, bindFinanceWorkspace } from '../../../src/services/finance/context.js';
import type { FinanceWorkspace } from '../../../src/types/finance.js';

describe('FinanceProposeEditTool', () => {
  const mockWorkspace: FinanceWorkspace = {
    id: 'ws_test',
    name: 'Test Business',
    revision: 1,
    updatedAt: new Date().toISOString(),
    source: 'test.csv',
    data: {
      currency: 'USD',
      records: [
        { sourceRow: 2, date: '2026-01-15', description: 'Hosting', category: 'Software', type: 'expense', amount: 5000 },
      ],
      duplicateRows: [],
    },
    budgets: [],
    scenarios: [],
  };

  const sessionId = 'finance-session-1';
  bindFinanceWorkspace(sessionId, mockWorkspace);

  it('successfully proposes adding a valid transaction', async () => {
    const tool = new FinanceProposeEditTool();
    const resultJson = await withFinanceContext(sessionId, () =>
      tool._call({
        type: 'add_transaction',
        description: 'Add client payment',
        transaction: {
          date: '2026-02-10',
          description: 'Client payment',
          category: 'Sales',
          type: 'income',
          amount: 10000,
        },
      })
    );

    const result = JSON.parse(resultJson);
    expect(result.status).toBe('pending_approval');
    expect(result.requiresApproval).toBe(true);
    expect(result.proposal.type).toBe('add_transaction');
    expect(result.proposal.transaction.amount).toBe(10000);
    expect(result.workspace.currency).toBe('USD');
  });

  it('rejects adding a transaction without transaction details', async () => {
    const tool = new FinanceProposeEditTool();
    await expect(
      withFinanceContext(sessionId, () =>
        tool._call({
          type: 'add_transaction',
          description: 'Empty transaction',
        })
      )
    ).rejects.toThrow('Supply transaction details');
  });

  it('successfully proposes updating a budget', async () => {
    const tool = new FinanceProposeEditTool();
    const resultJson = await withFinanceContext(sessionId, () =>
      tool._call({
        type: 'update_budget',
        description: 'Increase software budget',
        budget: {
          category: 'Software',
          amount: 80000,
        },
      })
    );

    const result = JSON.parse(resultJson);
    expect(result.status).toBe('pending_approval');
    expect(result.proposal.budget.category).toBe('Software');
    expect(result.proposal.budget.amount).toBe(80000);
  });
});

