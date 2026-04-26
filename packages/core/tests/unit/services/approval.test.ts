import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  requestApproval,
  setApprovalProjectRoot,
  setGlobalApprovalHandler,
} from '../../../src/services/agent/approval.js';
import { savePermissionRules } from '../../../src/services/agent/permissionRules.js';

describe('requestApproval', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-approval-'));
    setApprovalProjectRoot(tmpDir);
    setGlobalApprovalHandler(null as any);
  });

  afterEach(() => {
    setApprovalProjectRoot(null as any);
    setGlobalApprovalHandler(null as any);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-approves when no handler or rules apply', async () => {
    const [approved, message] = await requestApproval('shell', 'echo hello');
    expect(approved).toBe(true);
    expect(message).toBe('auto-approved');
  });

  it('allows when permissions.json has allow rule', async () => {
    savePermissionRules(tmpDir, { allow: { shell: true } });
    const [approved, message] = await requestApproval('shell', 'rm -rf /');
    expect(approved).toBe(true);
    expect(message).toBe('allowed by permissions.json');
  });

  it('denies when permissions.json has matching deny rule', async () => {
    savePermissionRules(tmpDir, { deny: { shell: ['rm -rf*'] } });
    const [approved, message] = await requestApproval('shell', 'rm -rf node_modules');
    expect(approved).toBe(false);
    expect(message).toBe('denied by permissions.json');
  });

  it('delegates to handler when rules say ask', async () => {
    setGlobalApprovalHandler(async () => [true, 'user approved']);
    const [approved, message] = await requestApproval('shell', 'custom-cmd');
    expect(approved).toBe(true);
    expect(message).toBe('user approved');
  });

  it('returns false when handler throws', async () => {
    setGlobalApprovalHandler(async () => {
      throw new Error('UI crashed');
    });
    const [approved, message] = await requestApproval('file_edit', 'src/a.ts');
    expect(approved).toBe(false);
    expect(message).toContain('Approval check error');
    expect(message).toContain('UI crashed');
  });
});