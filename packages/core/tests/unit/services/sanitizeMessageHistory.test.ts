import { describe, it, expect } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { sanitizeMessageHistory } from '../../../src/services/session/sanitizeMessageHistory.js';

describe('sanitizeMessageHistory', () => {
  it('passes through complete tool call sequences', () => {
    const messages = [
      new HumanMessage('hi'),
      new AIMessage({
        content: '',
        tool_calls: [{ id: 'tc1', name: 'read_file', args: { path: 'a.ts' } }],
      }),
      new ToolMessage({ content: 'ok', tool_call_id: 'tc1', name: 'read_file' }),
    ];
    const out = sanitizeMessageHistory(messages);
    expect(out).toHaveLength(3);
    expect(out[2]!.getType()).toBe('tool');
  });

  it('removes orphan results from restored or interrupted conversations', () => {
    const human = new HumanMessage('Recreate the template');
    const ai = new AIMessage('Previous response');
    const out = sanitizeMessageHistory([ai, new ToolMessage({content:'orphan',tool_call_id:'toolu_missing'}),human]);
    expect(out).toEqual([ai,human]);
  });

  it('keeps only matching results once and repairs missing results', () => {
    const ai = new AIMessage({content:'',tool_calls:[{id:'a',name:'validate_template',args:{}},{id:'b',name:'read_url',args:{}}]});
    const result = new ToolMessage({content:'records',tool_call_id:'a'});
    const out = sanitizeMessageHistory([ai,result,result,new ToolMessage({content:'unexpected',tool_call_id:'old'})]);
    expect(out).toHaveLength(3);
    expect(out[1]).toBe(result);
    expect((out[2] as ToolMessage).tool_call_id).toBe('b');
    expect(sanitizeMessageHistory(out)).toEqual(out);
  });

  it('inserts stub tool results for missing tool_call_ids', () => {
    const messages = [
      new AIMessage({
        content: '',
        tool_calls: [
          { id: 'tc1', name: 'run_shell', args: { command: 'pnpm start' } },
          { id: 'tc2', name: 'read_file', args: { path: 'b.ts' } },
        ],
      }),
      new ToolMessage({ content: 'only one', tool_call_id: 'tc1', name: 'run_shell' }),
      new HumanMessage('Can you run this project for me?'),
    ];

    const out = sanitizeMessageHistory(messages);
    expect(out).toHaveLength(4);
    expect(out[1]!.getType()).toBe('tool');
    expect((out[2] as ToolMessage).tool_call_id).toBe('tc2');
    expect(out[3]!.getType()).toBe('human');
  });

  it('inserts stubs when AI tool_calls have no following tool messages', () => {
    const messages = [
      new AIMessage({
        content: '',
        tool_calls: [{ id: 'tc1', name: 'run_shell', args: {} }],
      }),
      new HumanMessage('next question'),
    ];

    const out = sanitizeMessageHistory(messages);
    expect(out).toHaveLength(3);
    expect((out[1] as ToolMessage).tool_call_id).toBe('tc1');
    expect(out[2]!.getType()).toBe('human');
  });
});
describe('project context messages', () => {
  it('drops the per-turn context prompt (including copies saved by older builds)', async () => {
    const { SystemMessage, HumanMessage, AIMessage } = await import('@langchain/core/messages');
    const { PROJECT_CONTEXT_PREFIX } = await import('../../../src/services/session/transientMessages.js');
    const out = sanitizeMessageHistory([
      new SystemMessage({ content: `${PROJECT_CONTEXT_PREFIX}## Attached Files (read-only reference)\nbrief.md …` }),
      new HumanMessage({ content: 'hi' }),
      new SystemMessage({ content: 'Keep this real system note' }),
      new AIMessage({ content: 'hello' }),
    ]);
    expect(out.map((m) => m.getType())).toEqual(['human', 'system', 'ai']);
  });
});
