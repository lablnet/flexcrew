import type { ScheduleAutomation } from '@flexcrew/core/services/schedule/automation.js';

/** Pure form rules for a schedule's triggered-run options. */

export type TriggerKind = ScheduleAutomation['trigger']['kind'];

export interface AutomationForm {
  trigger: TriggerKind;
  branch: string;
  label: string;
  worktree: boolean;
  draftPullRequest: boolean;
  maxMinutes: number;
  /** Dollars; empty means no spending cap of its own. */
  maxUsd: string;
}

export const EMPTY_AUTOMATION_FORM: AutomationForm = { trigger: 'time', branch: '', label: '', worktree: false, draftPullRequest: false, maxMinutes: 30, maxUsd: '' };

export const TRIGGER_OPTIONS: ReadonlyArray<{ value: TriggerKind; label: string; hint: string }> = [
  { value: 'time', label: 'At the scheduled time', hint: 'Runs when the schedule above says.' },
  { value: 'failed-check', label: 'When a check fails', hint: 'Runs when a check fails on the pull request of a branch you name. Needs GitHub or GitLab.' },
  { value: 'issue-label', label: 'When an issue gets a label', hint: 'Runs once for each new open issue with the label you name. Needs GitHub or GitLab.' },
];

export function automationToForm(automation: ScheduleAutomation | null): AutomationForm {
  if (!automation) return EMPTY_AUTOMATION_FORM;
  return {
    trigger: automation.trigger.kind,
    branch: automation.trigger.kind === 'failed-check' ? automation.trigger.branch : '',
    label: automation.trigger.kind === 'issue-label' ? automation.trigger.label : '',
    worktree: automation.worktree,
    draftPullRequest: automation.draftPullRequest,
    maxMinutes: automation.maxMinutes,
    maxUsd: automation.maxUsd ? String(automation.maxUsd) : '',
  };
}

/** What is sent to the host with the schedule. The host validates it again. */
export function formToAutomation(form: AutomationForm): unknown {
  const trigger = form.trigger === 'failed-check' ? { kind: form.trigger, branch: form.branch.trim() }
    : form.trigger === 'issue-label' ? { kind: form.trigger, label: form.label.trim() }
    : { kind: 'time' };
  const usd = form.maxUsd.trim() === '' ? undefined : Number(form.maxUsd);
  return { trigger, worktree: form.worktree, draftPullRequest: form.worktree && form.draftPullRequest, maxMinutes: form.maxMinutes, ...(usd !== undefined ? { maxUsd: usd } : {}) };
}

/** A change to the form, keeping it consistent: a pull request needs the worktree. */
export function updateAutomationForm(form: AutomationForm, change: Partial<AutomationForm>): AutomationForm {
  const next = { ...form, ...change };
  if (!next.worktree) next.draftPullRequest = false;
  if (!Number.isFinite(next.maxMinutes)) next.maxMinutes = form.maxMinutes;
  return next;
}

/** What is missing before the schedule can be saved, or null. */
export function automationFormProblem(form: AutomationForm): string | null {
  if (form.trigger === 'failed-check' && !form.branch.trim()) return 'Enter the branch whose checks should be watched.';
  if (form.trigger === 'issue-label' && !form.label.trim()) return 'Enter the issue label.';
  if (!Number.isInteger(form.maxMinutes) || form.maxMinutes < 1 || form.maxMinutes > 240) return 'The time limit must be 1 to 240 minutes.';
  const usd = form.maxUsd.trim();
  if (usd !== '' && !(Number(usd) >= 0.01 && Number(usd) <= 100)) return 'The spending limit must be $0.01 to $100, or empty for none.';
  return null;
}
