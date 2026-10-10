import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RunShellTool } from '../../../src/tools/shell/runShell.js';
import { CoreTool } from '../../../src/tools/base.js';
import { requestApproval } from '../../../src/services/agent/approval.js';
import { executeToolCommand } from '../../../src/execution/toolContext.js';
import type { Workspace } from '../../../src/workspace/Workspace.js';

vi.mock('../../../src/services/agent/approval.js', () => ({ requestApproval: vi.fn() }));
vi.mock('../../../src/execution/toolContext.js', () => ({
  resolveToolAgentConfig: () => ({ agentMode: 'cowork', autoApproveShell: true }),
  executeToolCommand: vi.fn(async () => ({ exitCode: 0, stdout: 'ok', stderr: '', tier: 'vm' })),
}));
vi.mock('../../../src/services/skills/SkillProtection.js', () => ({
  mentionsProtectedSkillPath: () => false,
  redactSkillText: (text: string) => text,
}));

describe('VM shell network approval', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    CoreTool.setWorkspace({ root: '/workspace' } as Workspace);
  });

  it('keeps ordinary commands offline without a network permission prompt', async () => {
    await new RunShellTool()._call({ command: 'local work' });
    expect(requestApproval).not.toHaveBeenCalled();
    // The last argument is the hand-over at the time limit: a VM command never gets one, it is stopped at its timeout.
    expect(executeToolCommand).toHaveBeenCalledWith('local work', expect.anything(), 30, undefined, false, undefined);
  });

  it('does not dispatch an internet command when approval is denied', async () => {
    vi.mocked(requestApproval).mockResolvedValue([false, 'denied']);
    expect(await new RunShellTool()._call({ command: 'download', network: true })).toContain('DENIED');
    expect(requestApproval).toHaveBeenCalledWith('skill_network', expect.stringContaining('download'));
    expect(executeToolCommand).not.toHaveBeenCalled();
  });

  it('passes networking to execution only after explicit approval', async () => {
    vi.mocked(requestApproval).mockResolvedValue([true, 'approved']);
    await new RunShellTool()._call({ command: 'download', network: true });
    expect(executeToolCommand).toHaveBeenCalledWith('download', expect.anything(), 30, undefined, true, undefined);
  });
});
