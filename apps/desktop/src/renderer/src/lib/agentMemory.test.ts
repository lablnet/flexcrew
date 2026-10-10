import { describe, expect, it } from 'vitest';
import type { ScopedMemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';
import { canSaveDraft, draftOf, memoryGroups, memoryKey, memorySummary } from './agentMemory.js';

const note = (name: string, type: ScopedMemoryNote['type'], scope: ScopedMemoryNote['scope'] = 'project', updatedAt = '2026-01-02T10:00:00.000Z'): ScopedMemoryNote =>
  ({ name, type, scope, description: `About ${name}`, content: `Fact ${name}`, updatedAt });

describe('memoryGroups', () => {
  it('groups notes by kind in a fixed order and leaves empty kinds out', () => {
    const groups = memoryGroups([note('where-ci', 'reference'), note('use-tabs', 'feedback'), note('short-answers', 'feedback')]);
    expect(groups.map(group => [group.type, group.rows.map(row => row.name)])).toEqual([
      ['feedback', ['use-tabs', 'short-answers']],
      ['reference', ['where-ci']],
    ]);
    expect(groups[0].title).toBe('How you want it to work');
  });

  it('labels a note that applies in every project, and keeps same-named notes of the two scopes apart', () => {
    const rows = memoryGroups([note('style', 'feedback'), note('style', 'feedback', 'user')], memoryKey({ scope: 'user', name: 'style' }))[0].rows;
    expect(rows.map(row => [row.key, row.scopeLabel, row.open])).toEqual([['project:style', '', false], ['user:style', 'All projects', true]]);
  });

  it('shows when a note was written, and nothing for a time it cannot read', () => {
    expect(memoryGroups([note('a', 'user')])[0].rows[0].written).not.toBe('');
    expect(memoryGroups([note('a', 'user', 'project', '')])[0].rows[0].written).toBe('');
  });
});

describe('memorySummary', () => {
  it('counts the notes of each scope in plain words', () => {
    expect(memorySummary([])).toBe('Nothing saved yet.');
    expect(memorySummary([note('a', 'user')])).toContain('1 note the agent saved (1 for this project)');
    expect(memorySummary([note('a', 'user'), note('b', 'user', 'user'), note('c', 'user', 'user')])).toContain('3 notes the agent saved (1 for this project, 2 for all your projects)');
  });
});

describe('correcting a note', () => {
  const row = memoryGroups([note('a', 'user')])[0].rows[0];
  it('can be saved only when both fields are filled in and something changed', () => {
    expect(canSaveDraft(draftOf(row), row)).toBe(false);
    expect(canSaveDraft({ ...draftOf(row), content: 'A better fact' }, row)).toBe(true);
    expect(canSaveDraft({ ...draftOf(row), description: '  ' }, row)).toBe(false);
    expect(canSaveDraft({ ...draftOf(row), content: `  ${row.content}  ` }, row)).toBe(false);
  });
});
