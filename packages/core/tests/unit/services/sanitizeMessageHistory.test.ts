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