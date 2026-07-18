import { describe, expect, it } from 'vitest';
import { normalizeAutomation } from '@flexcrew/core/services/schedule/automation.js';
import { EMPTY_AUTOMATION_FORM, automationFormProblem, automationToForm, formToAutomation, updateAutomationForm } from './scheduleAutomation.js';

describe('schedule automation form', () => {
  it('round-trips through what the host accepts', () => {
    const form = { trigger: 'issue-label' as const, branch: '', label: ' bug ', worktree: true, draftPullRequest: true, maxMinutes: 20 };
    const saved = normalizeAutomation(formToAutomation(form))!;
    expect(saved).toEqual({ trigger: { kind: 'issue-label', label: 'bug' }, worktree: true, draftPullRequest: true, maxMinutes: 20 });
    expect(automationToForm(saved)).toEqual({ ...form, label: 'bug' });
    expect(normalizeAutomation(formToAutomation(EMPTY_AUTOMATION_FORM))).toBeNull();
    expect(automationToForm(null)).toEqual(EMPTY_AUTOMATION_FORM);
  });
  it('drops the pull request when the worktree is turned off', () => {
    const on = updateAutomationForm(EMPTY_AUTOMATION_FORM, { worktree: true, draftPullRequest: true });
    expect(on.draftPullRequest).toBe(true);
    expect(updateAutomationForm(on, { worktree: false }).draftPullRequest).toBe(false);
    expect(updateAutomationForm(on, { maxMinutes: Number.NaN }).maxMinutes).toBe(30);
  });
  it('says what is missing', () => {
    expect(automationFormProblem(EMPTY_AUTOMATION_FORM)).toBeNull();
    expect(automationFormProblem({ ...EMPTY_AUTOMATION_FORM, trigger: 'failed-check' })).toContain('branch');
    expect(automationFormProblem({ ...EMPTY_AUTOMATION_FORM, trigger: 'issue-label' })).toContain('label');
    expect(automationFormProblem({ ...EMPTY_AUTOMATION_FORM, maxMinutes: 0 })).toContain('1 to 240');
  });
});
