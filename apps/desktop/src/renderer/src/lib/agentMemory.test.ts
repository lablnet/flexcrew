import { describe, expect, it } from 'vitest';
import type { MemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';
import { memoryGroups, memorySummary } from './agentMemory.js';

const note = (name: string, type: MemoryNote['type'], updatedAt = '2026-01-02T10:00:00.000Z'): MemoryNote => ({ name, type, description: `About ${name}`, content: `Fact ${name}`, updatedAt });

describe('memoryGroups', () => {
  it('groups notes by kind in a fixed order and leaves empty kinds out', () => {
    const groups = memoryGroups([note('where-ci', 'reference'), note('use-tabs', 'feedback'), note('short-answers', 'feedback')]);
    expect(groups.map(group => [group.type, group.rows.map(row => row.name)])).toEqual([
      ['feedback', ['use-tabs', 'short-answers']],
      ['reference', ['where-ci']],
    ]);
    expect(groups[0].title).toBe('How you want it to work');
  });

  it('marks the one note the user opened', () => {
    const rows = memoryGroups([note('a', 'user'), note('b', 'user')], 'b')[0].rows;
    expect(rows.map(row => [row.name, row.open])).toEqual([['a', false], ['b', true]]);
  });

  it('shows when a note was written, and nothing for a time it cannot read', () => {
    expect(memoryGroups([note('a', 'user')])[0].rows[0].written).not.toBe('');
    expect(memoryGroups([note('a', 'user', '')])[0].rows[0].written).toBe('');
  });
});

describe('memorySummary', () => {
  it('counts the notes in plain words', () => {
    expect(memorySummary(0)).toBe('Nothing saved for this project yet.');
    expect(memorySummary(1)).toContain('1 note the agent saved');
    expect(memorySummary(3)).toContain('3 notes the agent saved');
  });
});
