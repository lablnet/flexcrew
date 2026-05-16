import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
vi.mock('../../../src/agent/lifecycle/compact.js', () => ({ maybeAutoCompact: () => null }));
vi.mock('../../../src/agent/lifecycle/history.js', () => ({
  saveHistory: vi.fn(),
  persistUserTurn: vi.fn(),
}));
import { invokeAgent } from '../../../src/agent/invoke.js';
import { saveHistory } from '../../../src/agent/lifecycle/history.js';

function agent(mode = 'datahub') {
  return {
    agentMode: mode,
    role: mode,
    config: { maxTurns: 25, model: 'test' },
    sessionName: 'test',
    context: { getContextForPrompt: () => '', state: { messages: [] } },
    budget: { addEstimate: vi.fn() },
    graph: {
      invoke: vi.fn().mockResolvedValue({ messages: [new AIMessage('Done')] }),
      getState: vi.fn(),
    },
  } as any;
}
afterEach(() => vi.clearAllMocks());
describe('graph execution limits', () => {
  it('allows 50 DataHub rounds and accounts for model/tools graph steps', async () => {
    const runtime = agent();
    await invokeAgent(runtime, 'Extract data');
    expect(runtime.graph.invoke.mock.calls[0][1].recursionLimit).toBe(110);
  });
  it('honors explicit call budgets and recursion overrides', async () => {
    const runtime = agent();
    await invokeAgent(runtime, 'Extract data', undefined, 10);
    expect(runtime.graph.invoke.mock.calls[0][1].recursionLimit).toBe(30);
    await invokeAgent(runtime, 'Continue', undefined, 10, { recursionLimit: 150 });
    expect(runtime.graph.invoke.mock.calls[1][1].recursionLimit).toBe(150);
  });
  it('recovers completed messages and reports a friendly limit error without rerunning tools', async () => {
    const runtime = agent();
    const error = Object.assign(new Error('Recursion limit'), { name: 'GraphRecursionError' });
    runtime.graph.invoke.mockRejectedValue(error);
    runtime.graph.getState.mockResolvedValue({
      values: {
        messages: [
          new HumanMessage('Extract'),
          new AIMessage('Found rows'),
          new ToolMessage({ content: 'orphan', tool_call_id: 'missing' }),
        ],
      },
    });
    await expect(invokeAgent(runtime, 'Extract')).rejects.toThrow('Send “continue”');
    expect(runtime.context.state.messages).toHaveLength(2);
    expect(saveHistory).toHaveBeenCalledWith(runtime);
    expect(runtime.graph.invoke).toHaveBeenCalledTimes(1);
  });
  it('retains partial model output when a stream fails', async () => {
    const runtime = agent();
    runtime.config.persistHistory = true;
    let saved: any[] = [];
    runtime.sessionStore = {
      load: () => saved,
      save: vi.fn((_name: string, messages: any[]) => {
        saved = messages;
      }),
    };
    runtime.graph.invoke.mockImplementation(async (_input: any, options: any) => {
      const runs = await options.callbacks.handleLLMStart({ id: ['test-model'] }, ['prompt']);
      await runs[0].handleLLMNewToken('Already generated');
      await runs[0].handleLLMError(new Error('Connection lost'));
      throw new Error('Connection lost');
    });
    await expect(invokeAgent(runtime, 'Extract')).rejects.toThrow('Connection lost');
    expect(runtime.context.state.messages.at(-1).content).toBe('Already generated');
    expect(saved.at(-1).content).toBe('Already generated');
  });
  it('preserves unrelated errors', async () => {
    const runtime = agent();
    runtime.graph.invoke.mockRejectedValue(new Error('Invalid credentials'));
    await expect(invokeAgent(runtime, 'Extract')).rejects.toThrow('Invalid credentials');
    expect(runtime.graph.getState).toHaveBeenCalledTimes(1);
  });
});
