import { describe, expect, it } from 'vitest';
import { listSavedRules, removeSavedRule } from '../../../src/services/agent/savedRules.js';
import type { PermissionRules } from '../../../src/types/permissions.js';

const rules: PermissionRules = {
  allow: { shell: ['pnpm test', 'git status'], file_write: true },
  deny: { shell: ['rm -rf'] },
  allowReadOnly: ['ls', 'git log'],
};

describe('listSavedRules', () => {
  it('lists read-only families, then allow, then deny rules', () => {
    expect(listSavedRules(rules).map((rule) => [rule.kind, rule.type, rule.pattern])).toEqual([
      ['read-only', 'shell', 'ls'], ['read-only', 'shell', 'git log'],
      ['allow', 'shell', 'pnpm test'], ['allow', 'shell', 'git status'], ['allow', 'file_write', ''],
      ['deny', 'shell', 'rm -rf'],
    ]);
    expect(listSavedRules({})).toEqual([]);
    expect(new Set(listSavedRules(rules).map((rule) => rule.id)).size).toBe(6);
  });
});

describe('removeSavedRule', () => {
  const idOf = (kind: string, pattern: string) => listSavedRules(rules).find((rule) => rule.kind === kind && rule.pattern === pattern)!.id;

  it('removes exactly one rule and leaves the rest', () => {
    const next = removeSavedRule(rules, idOf('allow', 'pnpm test'))!;
    expect(next.allow).toEqual({ shell: ['git status'], file_write: true });
    expect(next.deny).toEqual(rules.deny);
    expect(next.allowReadOnly).toEqual(rules.allowReadOnly);
    // The input is not changed.
    expect(rules.allow?.shell).toEqual(['pnpm test', 'git status']);
  });

  it('drops a type, or the read-only list, when its last rule goes', () => {
    expect(removeSavedRule(rules, idOf('deny', 'rm -rf'))!.deny).toEqual({});
    expect(removeSavedRule(rules, idOf('allow', ''))!.allow).toEqual({ shell: ['pnpm test', 'git status'] });
    const oneFamily = { allowReadOnly: ['ls'] };
    expect(removeSavedRule(oneFamily, listSavedRules(oneFamily)[0].id)).toEqual({});
    expect(removeSavedRule(rules, idOf('read-only', 'ls'))!.allowReadOnly).toEqual(['git log']);
  });

  it('changes nothing for an id that names no rule', () => {
    expect(removeSavedRule(rules, 'nonsense')).toBeNull();
    expect(removeSavedRule(rules, JSON.stringify(['allow', 'shell', 'not there']))).toBeNull();
  });
});
