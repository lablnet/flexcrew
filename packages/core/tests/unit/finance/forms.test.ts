import { describe, expect, it } from 'vitest';
import { budgetFromDraft, draftFromScenario, emptyScenarioDraft, scenarioFromDraft } from '../../../src/services/finance/forms.js';

describe('budget form', () => {
  it('parses a trimmed category and an exact amount', () => {
    expect(budgetFromDraft('2026-02', ' Payroll ', ' 8000 ')).toEqual({ month: '2026-02', category: 'Payroll', amount: 800000 });
  });

  it.each([['', '10'], ['Payroll', ''], ['Payroll', '1.234'], ['Payroll', '-5']])('rejects category %j with amount %j', (category, amount) => {
    expect(() => budgetFromDraft('2026-02', category, amount)).toThrow();
  });
});

describe('scenario form', () => {
  it('starts from the observed month and round-trips a scenario', () => {
    const draft = { ...emptyScenarioDraft(1400000, 915000), startingCash: '10000', incomeChangePercent: '-12.5' };
    expect(draft.monthlyIncome).toBe('14000.00');
    const scenario = scenarioFromDraft(draft, 'id-1');
    expect(scenario).toMatchObject({ id: 'id-1', name: 'Base case', startingCash: 1000000, monthlyIncome: 1400000, monthlyExpenses: 915000, incomeChangePercent: -12.5 });
    expect(scenarioFromDraft(draftFromScenario(scenario), 'id-1')).toEqual(scenario);
  });

  it('requires a name and a numeric cash-in change', () => {
    expect(() => scenarioFromDraft({ ...emptyScenarioDraft(0, 0), name: ' ', startingCash: '1' }, 'id')).toThrow('Name');
    expect(() => scenarioFromDraft({ ...emptyScenarioDraft(0, 0), startingCash: '1', incomeChangePercent: 'ten' }, 'id')).toThrow('percentage');
    expect(() => scenarioFromDraft(emptyScenarioDraft(0, 0), 'id')).toThrow();
  });
});
