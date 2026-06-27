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

  it('resolves a budget without a month to the latest month with data', async () => {
    const result = JSON.parse(await withFinanceContext(sessionId, () => new FinanceProposeEditTool()._call({
      type: 'update_budget', description: 'Cap software', budget: { category: 'Software', amount: 6000 },
    })));
    expect(result.proposal.budget.month).toBe('2026-01');
  });

  it('proposes a correction with the previous row for comparison', async () => {
    const result = JSON.parse(await withFinanceContext(sessionId, () => new FinanceProposeEditTool()._call({
      type: 'update_transaction', description: 'Fix hosting amount', sourceRow: 2,
      transaction: { date: '2026-01-15', description: 'Hosting', category: 'Software', type: 'expense', amount: 5500 },
    })));
    expect(result.proposal.sourceRow).toBe(2);
    expect(result.proposal).toMatchObject({ workspaceId: 'ws_test', revision: 1 });
    expect(result.proposal.previous).toMatchObject({ amount: 5000, description: 'Hosting' });
    expect(result.proposal.transaction.amount).toBe(5500);
  });

  it('rejects deletions of rows that do not exist or without a row', async () => {
    const tool = new FinanceProposeEditTool();
    await expect(withFinanceContext(sessionId, () => tool._call({ type: 'delete_transaction', description: 'Remove', sourceRow: 99 }))).rejects.toThrow('Row 99');
    await expect(withFinanceContext(sessionId, () => tool._call({ type: 'delete_transaction', description: 'Remove' }))).rejects.toThrow('sourceRow');
  });

  it('refuses to delete the only transaction', async () => {
    await expect(withFinanceContext(sessionId, () => new FinanceProposeEditTool()._call({ type: 'delete_transaction', description: 'Remove', sourceRow: 2 }))).rejects.toThrow('at least one transaction');
  });

  it('rejects impossible calendar dates before showing a card', async () => {
    await expect(withFinanceContext(sessionId, () => new FinanceProposeEditTool()._call({
      type: 'add_transaction', description: 'Bad date',
      transaction: { date: '2026-02-31', description: 'Rent', category: 'Rent', type: 'expense', amount: 100 },
    }))).rejects.toThrow('calendar date');
  });

  it('gives proposed scenarios a UUID so the approved draft can be saved', async () => {
    const result = JSON.parse(await withFinanceContext(sessionId, () => new FinanceProposeEditTool()._call({
      type: 'add_scenario', description: 'Hire an engineer',
      scenario: { name: 'Hire', startingCash: 1000000, monthlyIncome: 200000, monthlyExpenses: 250000, additionalMonthlyCost: 50000, incomeChangePercent: 0, oneTimeCost: 0 },
    })));
    expect(result.proposal.scenario.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('keeps only the payload for its type and applies the normalized values', async () => {
    const tool = new FinanceProposeEditTool();
    const result = JSON.parse(await withFinanceContext(sessionId, () => tool._call({
      type: 'update_budget',
      description: 'Cap software',
      budget: { category: '  Software  ', amount: 9000, month: '2026-01' },
      // Fields that do not belong to this proposal type must not leak into the card.
      workspaceName: 'Ignored', transaction: { date: '2026-01-01', description: 'x', category: 'x', type: 'expense', amount: 1 },
    } as never)));
    expect(result.proposal.budget.category).toBe('Software');
    expect(result.proposal.workspaceName).toBeUndefined();
    expect(result.proposal.transaction).toBeUndefined();
  });
});

