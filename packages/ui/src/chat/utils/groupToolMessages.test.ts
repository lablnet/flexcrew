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
});