import { describe, it, expect } from 'vitest';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { ContextManager } from '../../../src/context/manager.js';
import { maybeAutoCompact, runCompact } from '../../../src/agent/lifecycle/compact.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';

function mockAgent(context: ContextManager, config: Partial<AgentRuntime['config']> = {}): AgentRuntime {
  return {
    config: {
      autoCompact: true,
      autoCompactThreshold: 0.5,
      ...config,
    } as AgentRuntime['config'],
    context,
  } as AgentRuntime;
}

describe('maybeAutoCompact', () => {
  it('returns null when auto-compact is disabled', () => {
    const context = new ContextManager(100);
    context.setSystemPrompt('x'.repeat(200));
    for (let i = 0; i < 8; i++) {
      context.addMessage(new HumanMessage({ content: `msg ${i}` }));
    }
    const agent = mockAgent(context, { autoCompact: false });
    expect(maybeAutoCompact(agent)).toBeNull();
  });

  it('runCompact matches manual /compact behavior', () => {
    const context = new ContextManager();
    for (let i = 0; i < 8; i++) {
      context.addMessage(
        i % 2 === 0
          ? new HumanMessage({ content: `human ${i}` })
          : new AIMessage({ content: `ai ${i}` })
      );
    }
    const agent = mockAgent(context);
    const result = runCompact(agent, 'tests');
    expect(result.message).toContain('Compacted');
    expect(result.summary).toContain('Messages:');
    expect(result.focus).toBe('tests');
    expect(context.state.messages.length).toBe(5);
  });

  it('compacts when usage crosses threshold', () => {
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
    const result = maybeAutoCompact(agent);
    expect(result).toContain('Compacted');
    expect(context.state.messages.length).toBe(5);
  });
});