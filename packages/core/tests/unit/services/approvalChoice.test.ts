import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '../../../src/services/agent/approvalChoice.js';
import { AgentConfig } from '../../../src/types/core.js';
import { loadPermissionRules } from '../../../src/services/agent/permissionRules.js';

describe('approvalChoice', () => {
  let tmpHome: string;
  let projectRoot: string;
  const prevHome = process.env.AGENTBUILD_HOME;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-approval-'));
    projectRoot = path.join(tmpHome, 'proj');
    fs.mkdirSync(projectRoot, { recursive: true });
    process.env.AGENTBUILD_HOME = path.join(tmpHome, 'home');
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('auto-approves after always-allow for edits', () => {
    const config = { autoApproveEdits: false, autoApproveShell: false } as AgentConfig;
    const session = createApprovalSessionState();

    applyApprovalChoice('always', 'file_edit', 'Edit file: src/a.ts', config, session, projectRoot);

    expect(config.autoApproveEdits).toBe(true);
    expect(shouldAutoApprove('file_edit', config, session)).toBe(true);
    expect(shouldAutoApprove('file_write', config, session)).toBe(true);

    const rules = loadPermissionRules(projectRoot);
    expect(rules.allow?.file_edit).toBe(true);
  });

  it('auto-approves shell after always-allow', () => {
    const config = { autoApproveEdits: false, autoApproveShell: false } as AgentConfig;
    const session = createApprovalSessionState();

    applyApprovalChoice('always', 'shell', 'npm install', config, session, projectRoot);

    expect(config.autoApproveShell).toBe(true);
    expect(shouldAutoApprove('shell', config, session)).toBe(true);
  });
});