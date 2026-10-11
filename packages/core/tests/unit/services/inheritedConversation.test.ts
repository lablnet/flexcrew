import { describe, expect, it } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { inheritedConversation } from '../../../src/services/sessions/inheritedConversation.js';
import { nestedSessionApprovalText, normalizeNestedSessionRequest } from '../../../src/services/sessions/nestedSession.js';

const human = (id: string) => new HumanMessage({ id, content: `user ${id}` });
const ai = (id: string) => new AIMessage({ id, content: `answer ${id}` });

describe('inheritedConversation', () => {
  it('copies the conversation as it stands', () => {
    const messages = [human('h1'), ai('a1'), human('h2')];
    expect(inheritedConversation(messages).map((message) => message.id)).toEqual(['h1', 'a1', 'h2']);
  });

  it('keeps the most recent part of a long conversation and begins where the user speaks', () => {
    const messages = [human('h1'), ai('a1'), human('h2'), ai('a2'), human('h3'), ai('a3')];
    // A cut of 3 would begin on an answer; it begins on the user's message after it.
    expect(inheritedConversation(messages, 3).map((message) => message.id)).toEqual(['h3', 'a3']);
    expect(inheritedConversation([ai('a1')], 5)).toEqual([]);
  });

  it('does not hand over a tool call whose result was cut off or never arrived', () => {
    const call = new AIMessage({ id: 'a1', content: '', tool_calls: [{ id: 'call-1', name: 'read_file', args: {} }] });
    const result = new ToolMessage({ id: 't1', content: 'file text', tool_call_id: 'call-1' });
    const complete = inheritedConversation([human('h1'), call, result, ai('a2')]);
    expect(complete.map((message) => message.getType())).toEqual(['human', 'ai', 'tool', 'ai']);
    const unfinished = inheritedConversation([human('h1'), call]);
    const dangling = unfinished.filter((message) => message.getType() === 'ai' && ((message as AIMessage).tool_calls?.length ?? 0) > 0);
    const answered = unfinished.filter((message) => message.getType() === 'tool');
    expect(dangling.length).toBe(answered.length);
  });
});

describe('a nested chat that inherits the conversation', () => {
  const base = { title: 'Fix login', prompt: 'Fix it.' };

  it('is asked for only with context "conversation"', () => {
    expect(normalizeNestedSessionRequest({ ...base, context: 'conversation' })?.inheritConversation).toBe(true);
    expect(normalizeNestedSessionRequest({ ...base, context: 'fresh' })?.inheritConversation).toBeUndefined();
    expect(normalizeNestedSessionRequest(base)?.inheritConversation).toBeUndefined();
    expect(normalizeNestedSessionRequest({ ...base, inheritConversation: true })?.inheritConversation).toBeUndefined();
  });

  it('tells the user before it starts', () => {
    expect(nestedSessionApprovalText({ ...base, worktree: false, inheritConversation: true })).toContain('It starts with a copy of this conversation');
    expect(nestedSessionApprovalText({ ...base, worktree: false })).not.toContain('copy of this conversation');
  });
});
