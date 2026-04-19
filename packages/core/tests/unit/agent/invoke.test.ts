import { describe, it, expect } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { getLastAiContent, getRecentToolActivity } from '../../../src/agent/invoke.js';
import { ContextManager } from '../../../src/context/manager.js';
import { AgentRuntime } from '../../../src/types/agent_runtime.js';

function makeAgent(messages: Parameters<ContextManager['addMessage']>[0][]): AgentRuntime {
  const context = new ContextManager();
  for (const m of messages) {
    context.addMessage(m);
  }
  return { context } as AgentRuntime;
}

describe('getLastAiContent', () => {
  it('returns the most recent AI message content', () => {
    const agent = makeAgent([
      new HumanMessage({ content: 'hi' }),
      new AIMessage({ content: 'first reply' }),
      new HumanMessage({ content: 'again' }),
      new AIMessage({ content: 'second reply' }),
    ]);
    expect(getLastAiContent(agent)).toBe('second reply');
  });

  it('joins array content blocks', () => {
    const agent = makeAgent([
      new AIMessage({ content: ['part one', { type: 'text', text: 'part two' }] as any }),
    ]);
    expect(getLastAiContent(agent)).toContain('part one');
    expect(getLastAiContent(agent)).toContain('part two');
  });

  it('returns empty string when no AI messages exist', () => {
    const agent = makeAgent([new HumanMessage({ content: 'only human' })]);
    expect(getLastAiContent(agent)).toBe('');
  });
});

describe('getRecentToolActivity', () => {
  it('collects recent tool messages', () => {
    const agent = makeAgent([
      new ToolMessage({ content: 'read ok', tool_call_id: '1', name: 'read_file' }),
      new ToolMessage({ content: 'write ok', tool_call_id: '2', name: 'write_file' }),
    ]);
    const activity = getRecentToolActivity(agent);
    expect(activity).toHaveLength(2);
    expect(activity[0]).toContain('read_file');
    expect(activity[1]).toContain('write_file');
  });

  it('truncates very long tool output', () => {
    const agent = makeAgent([
      new ToolMessage({ content: 'x'.repeat(3000), tool_call_id: '1', name: 'shell' }),
    ]);
    const activity = getRecentToolActivity(agent, 1);
    expect(activity[0]).toContain('[truncated]');
    expect(activity[0].length).toBeLessThan(3000);
  });

  it('respects the limit parameter', () => {
    const agent = makeAgent(
      Array.from({ length: 6 }, (_, i) =>
        new ToolMessage({ content: `result ${i}`, tool_call_id: String(i), name: 'tool' })
      )
    );
    expect(getRecentToolActivity(agent, 2)).toHaveLength(2);
  });
});