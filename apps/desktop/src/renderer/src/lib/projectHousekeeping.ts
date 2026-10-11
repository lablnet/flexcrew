/**
 * What the "Approval rules and specialist branches" dialog shows. Pure: the component only draws this.
 */
import type { SavedRule } from '@flexcrew/core/services/agent/savedRules.js';
import type { SpecialistBranch } from '@flexcrew/core/services/worktree/specialistWorktree.js';

export interface RuleRow {
  id: string;
  /** What the rule does, in words. */
  effect: string;
  /** The command or pattern it covers. */
  subject: string;
  tone: 'allow' | 'deny';
}

const TYPE_NAMES: Record<string, string> = {
  shell: 'commands',
  file_write: 'file changes',
  file_delete: 'deleting files',
  dir_create: 'creating folders',
};

/** A saved rule as one row. */
export function ruleRow(rule: SavedRule): RuleRow {
  const what = TYPE_NAMES[rule.type] ?? rule.type.replace(/_/g, ' ');
  if (rule.kind === 'read-only') return { id: rule.id, effect: 'Always allowed while it only reads', subject: rule.pattern, tone: 'allow' };
  if (rule.kind === 'deny') return { id: rule.id, effect: `Never allowed (${what})`, subject: rule.pattern, tone: 'deny' };
  return { id: rule.id, effect: rule.pattern ? `Always allowed (${what})` : 'Always allowed', subject: rule.pattern || `All ${what}`, tone: 'allow' };
}

export interface BranchRow {
  id: string;
  branch: string;
  /** What it holds, in a few words. */
  holds: string;
  path: string;
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** A specialist's branch as one row. */
export function branchRow(branch: SpecialistBranch): BranchRow {
  const parts = [
    branch.work.unpushed.length > 0 ? count(branch.work.unpushed.length, 'commit', 'commits') : '',
    branch.work.uncommitted.length > 0 ? count(branch.work.uncommitted.length, 'uncommitted file', 'uncommitted files') : '',
  ].filter(Boolean);
  return { id: branch.id, branch: branch.branch, holds: parts.length ? `Work that is only here: ${parts.join(' and ')}` : 'Holds no work', path: branch.path };
}
