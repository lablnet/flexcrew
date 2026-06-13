import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withParentAgentContext } from '../../../../src/agent/parentContext.js';
import { runDelegation } from '../../../../src/services/agent/delegation.js';
import { requestApproval } from '../../../../src/services/agent/approval.js';
import type { AgentRuntime } from '../../../../src/types/agent_runtime.js';
import type { Workspace } from '../../../../src/workspace/Workspace.js';

vi.mock('../../../../src/services/agent/approval.js', () => ({ requestApproval: vi.fn() }));

beforeEach(() => vi.mocked(requestApproval).mockReset());

describe('shared delegation policy', () => {
  const parent = (isSubagent = false) => ({
    agent: { config: { isSubagent } } as AgentRuntime,
    role: 'cowork' as const,
    agentMode: 'cowork' as const,
  });
  const request = { role: 'coding' as const, task: 'Implement the requested fix', workspace: {} as Workspace };

  it('enforces approval inside the service used by generic and legacy tools', async () => {
    vi.mocked(requestApproval).mockResolvedValue([false, 'Declined']);
    const result = await withParentAgentContext(parent(), () => runDelegation(request));
    expect(result).toContain('[DENIED BY USER]');
    expect(requestApproval).toHaveBeenCalledExactlyOnceWith('agent_handoff', expect.stringContaining('cowork -> coding'));
  });

  it('blocks further delegation by subagents before approval', async () => {
    const result = await withParentAgentContext(parent(true), () => runDelegation(request));
    expect(result).toContain('Subagents cannot delegate');
    expect(requestApproval).not.toHaveBeenCalled();
  });

  it('rejects delegation to the current role', async () => {
    const result = await withParentAgentContext(parent(), () => runDelegation({ ...request, role: 'cowork' }));
    expect(result).toContain('do the task yourself');
    expect(requestApproval).not.toHaveBeenCalled();
  });
});
