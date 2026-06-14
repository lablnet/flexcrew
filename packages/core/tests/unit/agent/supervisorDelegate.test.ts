import { afterEach, describe, expect, it, vi } from 'vitest';

const subagentStub = {
  onToolStart: undefined as unknown,
  onToolEnd: undefined as unknown,
  invoke: vi.fn().mockResolvedValue(undefined),
  getLastAiContent: vi.fn().mockReturnValue('Delegated report'),
};

vi.mock('../../../src/agent/lifecycle/compact.js', () => ({ maybeAutoCompact: () => null }));
vi.mock('../../../src/agent/lifecycle/history.js', () => ({
  saveHistory: vi.fn(),
  persistUserTurn: vi.fn(),
}));
vi.mock('../../../src/agent/graph/supervisorRouter.js', () => ({
  classifyTaskRole: vi.fn().mockResolvedValue('cowork'),
}));
vi.mock('../../../src/agent/factory.js', () => ({
  createSubagent: vi.fn(() => subagentStub),
}));

import { invokeAgent } from '../../../src/agent/invoke.js';

afterEach(() => vi.clearAllMocks());

describe('supervisor auto-delegate surfacing', () => {
  it('fires onSupervisorDelegate and forwards tool callbacks to the subagent', async () => {
    const onSupervisorDelegate = vi.fn();
    const onToolStart = vi.fn();
    const onToolEnd = vi.fn();
    const runtime = {
      agentMode: 'build',
      role: 'coding',
      config: { supervisorEnabled: true, isSubagent: false, maxTurns: 10 },
      context: { state: { messages: [] }, getContextForPrompt: () => '' },
      budget: { isOverBudget: () => false },
      workspace: {},
      onSupervisorDelegate,
      onToolStart,
      onToolEnd,
    } as any;

    await invokeAgent(runtime, 'Draft a project summary doc');

    expect(onSupervisorDelegate).toHaveBeenCalledWith({ fromRole: 'coding', toRole: 'cowork' });
    expect(subagentStub.onToolStart).toBe(onToolStart);
    expect(subagentStub.onToolEnd).toBe(onToolEnd);
    expect(subagentStub.invoke).toHaveBeenCalledTimes(1);
    expect(String(runtime.context.state.messages[1].content)).toBe(
      '[Supervisor delegated to cowork]\n\nDelegated report'
    );
  });
});
