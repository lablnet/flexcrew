import { describe, it, expect } from 'vitest';
import { groupToolMessages, isToolOutputItem } from './groupToolMessages.js';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';

describe('groupToolMessages', () => {
  it('merges activity and output into a single collapsible item', () => {
    const messages: ChatMessage[] = [
      {
        id: 'a1',
        role: 'activity',
        content: 'Read · src/app.ts',
        kind: 'text',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'o1',
        role: 'tool',
        content: '``` src/app.ts\nconst x = 1\n```',
        kind: 'output',
        meta: 'Read · src/app.ts',
        timestamp: '2026-01-01T00:00:01.000Z',
      },
    ];

    const grouped = groupToolMessages(messages);
    expect(grouped).toHaveLength(1);
    expect(isToolOutputItem(grouped[0])).toBe(true);
    if (isToolOutputItem(grouped[0])) {
      expect(grouped[0].label).toBe('Read · src/app.ts');
      expect(grouped[0].content).toContain('const x = 1');
      expect(grouped[0].pending).toBeUndefined();
    }
  });

  it('marks the last activity as pending only while processing', () => {
    const messages: ChatMessage[] = [
      {
        id: 'a1',
        role: 'activity',
        content: 'Run · npm test',
        kind: 'text',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
    ];

    const idle = groupToolMessages(messages, { processing: false });
    expect(isToolOutputItem(idle[0]) && idle[0].pending).toBe(false);

    const active = groupToolMessages(messages, { processing: true });
    expect(isToolOutputItem(active[0]) && active[0].pending).toBe(true);
  });

  const at = '2026-01-01T00:00:00.000Z';
  const activity = (id: string, content: string): ChatMessage => ({ id, role: 'activity', content, kind: 'text', timestamp: at });
  const output = (id: string, content: string, meta?: string): ChatMessage => ({ id, role: 'tool', content, kind: 'output', meta, timestamp: at });
  const cards = (messages: ChatMessage[], processing = false) =>
    groupToolMessages(messages, { processing }).filter(isToolOutputItem).map((item) => [item.label, item.content, !!item.pending, item.activityId]);

  it('pairs parallel calls with their own results, whatever order they finish in', () => {
    const messages = [
      activity('a1', 'Spawn subagent · Backend'),
      activity('a2', 'Spawn subagent · Web'),
      output('o2', 'web report', 'Spawn subagent · Web'),
      output('o1', 'backend report', 'Spawn subagent · Backend'),
    ];
    expect(cards(messages)).toEqual([
      ['Spawn subagent · Backend', 'backend report', false, 'a1'],
      ['Spawn subagent · Web', 'web report', false, 'a2'],
    ]);
  });

  it('keeps every unfinished call of a parallel batch pending, not only the last', () => {
    const batch = [activity('a1', 'Spawn subagent · Backend'), activity('a2', 'Spawn subagent · Web')];
    expect(cards(batch, true).map((card) => card[2])).toEqual([true, true]);

    // One finished: the other is still running.
    const oneDone = [...batch, output('o2', 'web report', 'Spawn subagent · Web')];
    expect(cards(oneDone, true)).toEqual([
      ['Spawn subagent · Backend', '', true, 'a1'],
      ['Spawn subagent · Web', 'web report', false, 'a2'],
    ]);
    expect(cards(oneDone, false).map((card) => card[2])).toEqual([false, false]);
  });

  it('gives calls with the same label one result each, in order', () => {
    const messages = [activity('a1', 'Read · a.ts'), activity('a2', 'Read · a.ts'), output('o1', 'first', 'Read · a.ts'), output('o2', 'second', 'Read · a.ts')];
    expect(cards(messages).map((card) => card[1])).toEqual(['first', 'second']);
  });

  it('does not hand an unlabelled result to an activity further back', () => {
    const messages = [activity('a1', 'Update todos'), activity('a2', 'Run · npm test'), output('o2', 'ok')];
    expect(cards(messages)).toEqual([
      ['Update todos', '', false, 'a1'],
      ['Run · npm test', 'ok', false, 'a2'],
    ]);
  });

  it('stops treating a call as running once the model has moved on', () => {
    const noResult = activity('a1', 'Update todos');
    // A new tool call after a result means the earlier batch is over.
    expect(cards([noResult, activity('a2', 'Run · a'), output('o2', 'ok', 'Run · a'), activity('a3', 'Run · b')], true).map((card) => card[2])).toEqual([false, false, true]);
    // So does an assistant reply.
    const reply: ChatMessage = { id: 'm1', role: 'assistant', content: 'done', kind: 'markdown', timestamp: at };
    expect(cards([noResult, reply], true).map((card) => card[2])).toEqual([false]);
  });
});
