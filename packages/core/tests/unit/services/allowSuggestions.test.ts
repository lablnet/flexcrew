import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ALLOW_SUGGESTION_AFTER, ApprovalHistory, allowedByReadOnlyFamilies, readOnlyFamilies, saveReadOnlyFamilies } from '../../../src/services/agent/allowSuggestions.js';
import { loadPermissionRules } from '../../../src/services/agent/permissionRules.js';

describe('readOnlyFamilies', () => {
  it('names the family of a command that only reads', () => {
    expect(readOnlyFamilies('git status')).toEqual(['git status']);
    expect(readOnlyFamilies('git log --oneline -5')).toEqual(['git log']);
    expect(readOnlyFamilies('ls -la src')).toEqual(['ls']);
    expect(readOnlyFamilies('git diff | head -20')).toEqual(['git diff', 'head']);
    expect(readOnlyFamilies('ls && ls src')).toEqual(['ls']);
  });

  it('has none for a command that writes, is on the always-ask list, or cannot be read by the rules', () => {
    for (const command of ['rm -rf build', 'git push', 'git commit -m x', 'pnpm test', 'ls > out.txt', 'cat $(which sh)', 'git status; rm x', 'curl https://example.com', 'sudo ls', '']) {
      expect(readOnlyFamilies(command), command).toBeNull();
    }
  });
});

describe('allowedByReadOnlyFamilies', () => {
  const rules = { allowReadOnly: ['git status', 'ls'] };

  it('allows a command only when every part is a saved family', () => {
    expect(allowedByReadOnlyFamilies('git status --short', rules)).toBe(true);
    expect(allowedByReadOnlyFamilies('ls -la && git status', rules)).toBe(true);
    expect(allowedByReadOnlyFamilies('git log', rules)).toBe(false);
    expect(allowedByReadOnlyFamilies('git status | head', rules)).toBe(false);
  });

  it('never allows something that is not read-only, however it is written', () => {
    const saved = { allowReadOnly: ['git status', 'ls', 'sort', 'git diff', 'rg', 'file'] };
    for (const command of ['sort --out=package.json /dev/null', "git diff '--output=src/index.ts'", 'git diff --outpu=x', 'rg --hostname-bin ./evil foo', 'file --compile -m x', "sort '-o' x a"]) {
      expect(allowedByReadOnlyFamilies(command, saved), command).toBe(false);
    }
    for (const command of ['git status; rm -rf x', 'git status && git push', 'ls > /etc/hosts', 'ls `rm x`', 'git status --output=/tmp/x', 'l""s; rm x', 'ls\nrm x']) {
      expect(allowedByReadOnlyFamilies(command, rules), command).toBe(false);
    }
  });

  it('allows nothing without saved families', () => {
    expect(allowedByReadOnlyFamilies('ls', {})).toBe(false);
    expect(allowedByReadOnlyFamilies('ls', { allowReadOnly: [] })).toBe(false);
  });
});

describe('ApprovalHistory', () => {
  const allow = (history: ApprovalHistory, command: string, times: number, project = '/p') => { for (let index = 0; index < times; index++) history.record(project, command); };

  it('offers a family once it was allowed often enough, and not before', () => {
    const history = new ApprovalHistory();
    allow(history, 'git status', ALLOW_SUGGESTION_AFTER - 1);
    expect(history.suggestion('/p', 'git status --short', {})).toBeNull();
    allow(history, 'git status -s', 1);
    expect(history.suggestion('/p', 'git status --short', {})).toEqual({ families: ['git status'], label: 'Always allow “git status” (read only)' });
  });

  it('counts per project and per family', () => {
    const history = new ApprovalHistory();
    allow(history, 'git status', ALLOW_SUGGESTION_AFTER);
    expect(history.suggestion('/other', 'git status', {})).toBeNull();
    expect(history.suggestion('/p', 'git log', {})).toBeNull();
  });

  it('needs every part of a pipeline to have been allowed, and names only what is not saved yet', () => {
    const history = new ApprovalHistory();
    allow(history, 'git diff', ALLOW_SUGGESTION_AFTER);
    expect(history.suggestion('/p', 'git diff | head', {})).toBeNull();
    allow(history, 'git diff | head -5', ALLOW_SUGGESTION_AFTER);
    expect(history.suggestion('/p', 'git diff | head', {})?.families).toEqual(['git diff', 'head']);
    expect(history.suggestion('/p', 'git diff | head', { allowReadOnly: ['head'] })?.label).toBe('Always allow “git diff” (read only)');
    expect(history.suggestion('/p', 'git diff | head', { allowReadOnly: ['head', 'git diff'] })).toBeNull();
  });

  it('never counts or offers a command that is not read-only', () => {
    const history = new ApprovalHistory();
    allow(history, 'rm -rf build', 10);
    allow(history, 'git push', 10);
    expect(history.suggestion('/p', 'rm -rf build', {})).toBeNull();
    expect(history.suggestion('/p', 'git push', {})).toBeNull();
  });
});

describe('saveReadOnlyFamilies', () => {
  let home: string;
  const saved = process.env.FLEXCREW_HOME;
  beforeEach(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'allow-rules-')); process.env.FLEXCREW_HOME = home; });
  afterEach(() => {
    if (saved === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = saved;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('adds the families of a read-only command to the project\'s rules and keeps the other rules', () => {
    const project = path.join(home, 'project');
    fs.mkdirSync(project);
    expect(saveReadOnlyFamilies(project, 'git status')).toEqual(['git status']);
    expect(saveReadOnlyFamilies(project, 'git status | head')).toEqual(['git status', 'head']);
    const rules = loadPermissionRules(project);
    expect(rules.allowReadOnly).toEqual(['git status', 'head']);
    expect(rules.allow).toEqual({});
    expect(allowedByReadOnlyFamilies('git status -s | head -3', rules)).toBe(true);
  });

  it('saves nothing for a command that is not read-only', () => {
    const project = path.join(home, 'project');
    fs.mkdirSync(project);
    expect(saveReadOnlyFamilies(project, 'git push')).toBeNull();
    expect(loadPermissionRules(project).allowReadOnly).toBeUndefined();
  });
});
