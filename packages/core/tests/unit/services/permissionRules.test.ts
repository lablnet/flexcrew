import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  evaluatePermission,
  formatPermissionRules,
  getPermissionsPath,
  loadPermissionRules,
  savePermissionRules,
} from '../../../src/services/agent/permissionRules.js';

describe('evaluatePermission', () => {
  it('denies when deny pattern matches', () => {
    const decision = evaluatePermission('shell', 'rm -rf node_modules', {
      deny: { shell: ['rm -rf*'] },
    });
    expect(decision).toBe('deny');
  });

  it('allows when allow rule is true', () => {
    const decision = evaluatePermission('file_edit', 'src/foo.ts', {
      allow: { file_edit: true },
    });
    expect(decision).toBe('allow');
  });

  it('allows shell commands matching allow patterns', () => {
    const decision = evaluatePermission('shell', 'pnpm test --run', {
      allow: { shell: ['pnpm test*'] },
    });
    expect(decision).toBe('allow');
  });

  it('asks when no rule matches', () => {
    const decision = evaluatePermission('shell', 'unknown-command', {});
    expect(decision).toBe('ask');
  });

  it('deny takes precedence over allow', () => {
    const decision = evaluatePermission('shell', 'pnpm test', {
      allow: { shell: true },
      deny: { shell: ['pnpm test*'] },
    });
    expect(decision).toBe('deny');
  });
});

describe('permissionRules persistence', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-perms-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns default rules when file is missing', () => {
    expect(loadPermissionRules(tmpDir)).toEqual({ allow: {}, deny: {} });
  });

  it('saves and loads rules from disk', () => {
    const rules = { allow: { file_edit: true }, deny: { shell: ['rm -rf*'] } };
    savePermissionRules(tmpDir, rules);
    expect(getPermissionsPath(tmpDir)).toContain('permissions.json');
    expect(loadPermissionRules(tmpDir)).toEqual(rules);
  });

  it('formats rules for display', () => {
    const formatted = formatPermissionRules({
      allow: { shell: ['pnpm test*'] },
      deny: { shell: ['rm -rf*'] },
    });
    expect(formatted).toContain('Permission Rules');
    expect(formatted).toContain('allow:');
    expect(formatted).toContain('pnpm test*');
    expect(formatted).toContain('rm -rf*');
  });
});