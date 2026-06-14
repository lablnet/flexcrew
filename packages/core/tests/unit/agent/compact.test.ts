import { describe, it, expect, vi } from 'vitest';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { ContextManager } from '../../../src/context/manager.js';
import { maybeAutoCompact, runCompact } from '../../../src/agent/lifecycle/compact.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';

function mockAgent(
  context: ContextManager,
  config: Partial<AgentRuntime['config']> = {},
  askSideQuestion?: (prompt: string) => Promise<string>
): AgentRuntime {
  return {
    config: {
      autoCompact: true,
      autoCompactThreshold: 0.5,
      ...config,
    } as AgentRuntime['config'],
    context,
    askSideQuestion,
  } as AgentRuntime;
}

describe('maybeAutoCompact', () => {
  it('returns null when auto-compact is disabled', async () => {
    const context = new ContextManager(100);
    context.setSystemPrompt('x'.repeat(200));
    for (let i = 0; i < 8; i++) {
      context.addMessage(new HumanMessage({ content: `msg ${i}` }));
    }
    const agent = mockAgent(context, { autoCompact: false });
    expect(await maybeAutoCompact(agent)).toBeNull();
  });

  it('runCompact matches manual /compact behavior', async () => {
    const context = new ContextManager();
    for (let i = 0; i < 8; i++) {
      context.addMessage(
        i % 2 === 0
          ? new HumanMessage({ content: `human ${i}` })
          : new AIMessage({ content: `ai ${i}` })
      );
    }
    const agent = mockAgent(context);
    const result = await runCompact(agent, 'tests');
    expect(result.message).toContain('Compacted');
    expect(result.summary).toContain('Messages:');
    expect(result.focus).toBe('tests');
    expect(context.state.messages.length).toBe(5);
  });

  it('uses LLM summarization via askSideQuestion with focus hint', async () => {
    const context = new ContextManager();
    for (let i = 0; i < 8; i++) {
      context.addMessage(
        i % 2 === 0
          ? new HumanMessage({ content: `human ${i}` })
          : new AIMessage({ content: `ai ${i}` })
      );
    }
    const askSideQuestion = vi.fn().mockResolvedValue('Focused summary on auth tests.');
    const agent = mockAgent(context, {}, askSideQuestion);

    const result = await runCompact(agent, 'auth tests');
    expect(result.message).toContain('Compacted');
    expect(askSideQuestion).toHaveBeenCalledTimes(1);
    const prompt = askSideQuestion.mock.calls[0][0] as string;
    expect(prompt).toContain('auth tests');
    expect(prompt).toContain('[human] human 0');
    expect(String(context.state.messages[0].content)).toContain('Focused summary on auth tests.');
  });

  it('falls back to deterministic summary if askSideQuestion fails', async () => {
    const context = new ContextManager();
    for (let i = 0; i < 8; i++) {
      context.addMessage(
        i % 2 === 0
          ? new HumanMessage({ content: `human ${i}` })
          : new AIMessage({ content: `ai ${i}` })
      );
    }
    const askSideQuestion = vi.fn().mockRejectedValue(new Error('network error'));
    const agent = mockAgent(context, {}, askSideQuestion);

    const result = await runCompact(agent);
    expect(result.message).toContain('Compacted');
    expect(context.state.messages.length).toBe(5);
    expect(String(context.state.messages[0].content)).toContain('Key user requests:');
  });

  it('compacts when usage crosses threshold', async () => {
    const context = new ContextManager(100);
    context.setSystemPrompt('x'.repeat(200));
    for (let i = 0; i < 8; i++) {
      context.addMessage(
        i % 2 === 0
          ? new HumanMessage({ content: `human ${i}` })
          : new AIMessage({ content: `ai ${i}` })
      );
    }
    const agent = mockAgent(context);
    const result = await maybeAutoCompact(agent);
    expect(result).toContain('Compacted');
    expect(context.state.messages.length).toBe(5);
  });
});