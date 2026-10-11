/**
 * The saved approval rules of a project (`permissions.json`) as a list a person can read and
 * prune: what is always allowed, what is always denied, and the read-only command families.
 * Pure: reading and writing the file stays with `permissionRules.ts`.
 */
import type { PermissionRules } from '../../types/permissions.js';

export type SavedRuleKind = 'read-only' | 'allow' | 'deny';

export interface SavedRule {
  /** Identifies the rule for removal; built from its kind, type and text. */
  id: string;
  kind: SavedRuleKind;
  /** The approval type it applies to (`shell`, `file_write`, …). */
  type: string;
  /** The command family or pattern; empty for a rule that covers the whole type. */
  pattern: string;
}

const ruleId = (kind: SavedRuleKind, type: string, pattern: string) => JSON.stringify([kind, type, pattern]);

/**
 * Every saved rule, read-only families first, then allow, then deny.
 *
 * @param rules The project's rules
 */
export function listSavedRules(rules: PermissionRules): SavedRule[] {
  const list: SavedRule[] = [];
  for (const family of rules.allowReadOnly ?? []) list.push({ id: ruleId('read-only', 'shell', family), kind: 'read-only', type: 'shell', pattern: family });
  for (const [type, value] of Object.entries(rules.allow ?? {})) {
    if (value === true) list.push({ id: ruleId('allow', type, ''), kind: 'allow', type, pattern: '' });
    else if (Array.isArray(value)) for (const pattern of value) list.push({ id: ruleId('allow', type, pattern), kind: 'allow', type, pattern });
  }
  for (const [type, patterns] of Object.entries(rules.deny ?? {})) {
    for (const pattern of patterns ?? []) list.push({ id: ruleId('deny', type, pattern), kind: 'deny', type, pattern });
  }
  return list;
}

/**
 * The rules without one rule. An id that names no rule changes nothing, so a stale list can never
 * remove something else.
 *
 * @param rules The project's rules
 * @param id The rule to remove, as `listSavedRules` gave it
 * @returns The new rules, or null when no rule has that id
 */
export function removeSavedRule(rules: PermissionRules, id: string): PermissionRules | null {
  const target = listSavedRules(rules).find((rule) => rule.id === id);
  if (!target) return null;
  if (target.kind === 'read-only') {
    const left = (rules.allowReadOnly ?? []).filter((family) => family !== target.pattern);
    const { allowReadOnly: _dropped, ...rest } = rules;
    return left.length > 0 ? { ...rest, allowReadOnly: left } : rest;
  }
  const section = target.kind === 'allow' ? 'allow' : 'deny';
  const ofSection = { ...(rules[section] ?? {}) } as Record<string, boolean | string[]>;
  const current = ofSection[target.type];
  const left = Array.isArray(current) ? current.filter((pattern) => pattern !== target.pattern) : [];
  if (left.length > 0) ofSection[target.type] = left;
  else delete ofSection[target.type];
  return { ...rules, [section]: ofSection };
}
