import { describe, expect, it } from 'vitest';
import { groupsInProject, nestCandidates, organizeEntries } from './chatOrganize.js';

describe('organizeEntries', () => {
  it('offers to group and nest a chat that is neither', () => {
    expect(organizeEntries(undefined, undefined).map(entry => entry.label)).toEqual(['Move to group…', 'Nest under a chat…']);
  });

  it('offers to leave the group and to show the chat on its own when it has them', () => {
    const entries = organizeEntries({ group: 'Release', parent: 'code-1' }, 'Fix login');
    expect(entries.map(entry => entry.id)).toEqual(['move-to-group', 'leave-group', 'nest-under', 'unnest']);
    expect(entries.find(entry => entry.id === 'leave-group')?.label).toBe('Remove from "Release"');
    expect(entries.find(entry => entry.id === 'unnest')?.label).toContain('Fix login');
    expect(entries.filter(entry => entry.opens === null).map(entry => entry.id)).toEqual(['leave-group', 'unnest']);
  });
});

describe('groupsInProject', () => {
  it('lists the groups used in the same project, once each, by name', () => {
    const groups: Record<string, string> = { 'code-1': 'Release', 'code-2': 'bugs', 'code-3': 'Release', 'code-9': 'Elsewhere' };
    const chats = ['code-1', 'code-2', 'code-3', 'code-9'].map(name => ({ name }));
    expect(groupsInProject(chats, name => groups[name], name => name !== 'code-9')).toEqual(['bugs', 'Release']);
  });
});

describe('nestCandidates', () => {
  const chats = [
    { name: 'code-1' }, { name: 'code-2' }, { name: 'code-3' }, { name: 'code-old', archived: true },
    { name: 'cowork-1' }, { name: 'code-other' },
  ];
  const parents: Record<string, string> = { 'code-3': 'code-2' };
  const sameProject = (name: string) => name !== 'code-other';

  it('offers chats of the same kind and project, never the chat itself, an archived chat or a loop', () => {
    expect(nestCandidates('code-2', chats, name => parents[name], sameProject)).toEqual(['code-1']);
    expect(nestCandidates('code-1', chats, name => parents[name], sameProject)).toEqual(['code-2', 'code-3']);
  });
});
