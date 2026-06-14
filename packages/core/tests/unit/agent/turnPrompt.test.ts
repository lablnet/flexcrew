import { describe, expect, it } from 'vitest';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { MemorySaver } from '@langchain/langgraph';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { buildTurnModelMessages, getTurnSkillPrompt, withTurnSkillPrompt, LEGACY_SKILL_PROMPT_PREFIX } from '../../../src/agent/prompt/turn.js';
import { sanitizeMessageHistory } from '../../../src/services/session/sanitizeMessageHistory.js';

describe('transient skill prompt context', () => {
  it('supplies only the current suggestions to the model and never checkpoints them across turns', async () => {
    const captured: BaseMessage[][] = [];
    const graph = createReactAgent({
      llm: new FakeListChatModel({ responses: ['First answer', 'Second answer'] }),
      tools: [],
      checkpointer: new MemorySaver(),
      prompt: state => {
        const input = buildTurnModelMessages('Base system policy', state.messages, getTurnSkillPrompt());
        captured.push(input);
        return input;
      },
    });
    const config = { configurable: { thread_id: 'turn-prompt-test' } };
    await withTurnSkillPrompt(`${LEGACY_SKILL_PROMPT_PREFIX}- docx: Word`, () => graph.invoke({ messages: [new HumanMessage('Create a document')] }, config));
    const result = await withTurnSkillPrompt(`${LEGACY_SKILL_PROMPT_PREFIX}- xlsx: Excel`, () => graph.invoke({ messages: [new HumanMessage('Now a spreadsheet')] }, config));
    const last = captured.at(-1)!;
    expect(last.filter(message => message.getType() === 'system')).toHaveLength(2);
    expect(last.some(message => String(message.content).includes('- docx:'))).toBe(false);
    expect(last.some(message => String(message.content).includes('- xlsx:'))).toBe(true);
    expect(result.messages.filter(message => message.getType() === 'system')).toEqual([]);
    const checkpoint = await graph.getState(config);
    expect(checkpoint.values.messages.filter((message: BaseMessage) => message.getType() === 'system')).toEqual([]);
    expect(JSON.stringify(checkpoint.metadata)).not.toContain('Task-relevant skill suggestions');
    expect(JSON.stringify(checkpoint.config)).not.toContain('Task-relevant skill suggestions');
  });

  it('isolates concurrent turns and clears context after completion', async () => {
    await Promise.all(['first', 'second'].map(prompt => withTurnSkillPrompt(prompt, async () => {
      await Promise.resolve();
      expect(getTurnSkillPrompt()).toBe(prompt);
    })));
    expect(getTurnSkillPrompt()).toBe('');
  });

  it('removes legacy generated suggestions during history repair without removing user or real system messages', () => {
    const user = new HumanMessage(`${LEGACY_SKILL_PROMPT_PREFIX}user-provided text`);
    const system = new SystemMessage('Existing system instruction');
    const answer = new AIMessage('Kept answer');
    const legacy = new SystemMessage(`${LEGACY_SKILL_PROMPT_PREFIX}- docx: old suggestion`);
    expect(sanitizeMessageHistory([system, legacy, user, answer])).toEqual([system, user, answer]);
    expect(buildTurnModelMessages('Base', [legacy, user, answer], '')).toHaveLength(3);
  });

  it('preserves real tool results when removing a legacy suggestion between call and result', () => {
    const call = new AIMessage({ content: '', tool_calls: [{ id: 'read', name: 'read_file', args: {} }] });
    const result = new ToolMessage({ content: 'actual file contents', tool_call_id: 'read' });
    const legacy = new SystemMessage(`${LEGACY_SKILL_PROMPT_PREFIX}- docx: old`);
    expect(sanitizeMessageHistory([call, legacy, result])).toEqual([call, result]);
  });
});
