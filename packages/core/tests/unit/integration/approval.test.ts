import { afterEach, describe, expect, it, vi } from 'vitest';
import { setGlobalApprovalHandler, requestApproval } from '../../../src/services/agent/approval.js';
import { getParentAgentContext } from '../../../src/agent/parentContext.js';
import {
  evaluatePermission,
  loadPermissionRules,
} from '../../../src/services/agent/permissionRules.js';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '../../../src/services/agent/approvalChoice.js';
import type { AgentConfig } from '../../../src/types/core.js';

vi.mock('../../../src/agent/parentContext.js', () => ({ getParentAgentContext: vi.fn() }));
vi.mock('../../../src/services/agent/permissionRules.js', () => ({
  evaluatePermission: vi.fn(),
  loadPermissionRules: vi.fn(),
  savePermissionRules: vi.fn(),
}));
afterEach(() => {
  setGlobalApprovalHandler(null);
  vi.resetAllMocks();
});
function integration(isSubagent = false) {
  const config = {
    projectRoot: '/workspace/integration',
    role: 'email',
    agentMode: 'cowork',
    isSubagent,
    autoApproveShell: true,
    autoApproveEdits: true,
    permissionMode: 'act',
  } as AgentConfig;
  vi.mocked(getParentAgentContext).mockReturnValue({ agent: { config } } as ReturnType<
    typeof getParentAgentContext
  >);
  vi.mocked(evaluatePermission).mockReturnValue('allow');
  return config;
}

describe('Integration explicit approvals', () => {
  it('fails closed without an approval handler, even for subagents with auto-approve flags', async () => {
    integration(true);
    expect((await requestApproval('shell', 'cat private.txt'))[0]).toBe(false);
  });
  it('uses the caller workspace and never bypasses the handler through an allow rule', async () => {
    integration(true);
    const handler = vi.fn().mockResolvedValue([false, 'human denied', false]);
    setGlobalApprovalHandler(handler);
    expect(await requestApproval('shell', 'echo hi')).toEqual([false, 'human denied']);
    expect(loadPermissionRules).toHaveBeenCalledWith('/workspace/integration');
    expect(handler).toHaveBeenCalledWith('integration_action', '[shell] echo hi');
  });
  it('honors deny rules before contacting the user', async () => {
    integration();
    vi.mocked(evaluatePermission).mockReturnValue('deny');
    const handler = vi.fn();
    setGlobalApprovalHandler(handler);
    expect((await requestApproval('shell', 'rm -rf .'))[0]).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });
  it('cannot turn a single integration approval into blanket shell or edit access', () => {
    const config = integration(true);
    const session = createApprovalSessionState();
    expect(shouldAutoApprove('shell', config, session)).toBe(false);
    expect(shouldAutoApprove('integration_action', config, session)).toBe(false);
    expect(
      applyApprovalChoice('always', 'integration_action', 'send email', config, session)[2]
    ).toBe(false);
    expect(session).toEqual({ autoApproveShell: false, autoApproveEdits: false });
  });
});

describe('Cowork connector approval inheritance', () => {
  it('requires a human connector decision in Act mode, including ordinary Cowork subagents', async () => {
    const config = integration(true);
    config.role = 'cowork';
    const handler = vi.fn().mockResolvedValue([false, 'human denied', false]);
    setGlobalApprovalHandler(handler);
    expect(await requestApproval('integration_action', 'read calendar')).toEqual([
      false,
      'human denied',
    ]);
    expect(handler).toHaveBeenCalledWith('integration_action', 'read calendar');
    expect(shouldAutoApprove('integration_action', config, createApprovalSessionState())).toBe(
      false
    );
  });
});
