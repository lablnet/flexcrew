import { describe, it, expect } from 'vitest';
import { filterNavGroups } from './settingsNav.js';

const groups = [
  { title: 'Personal', items: [{ name: 'General' }, { name: 'Chat history' }] },
  { title: 'Models', items: [{ name: 'Models & providers' }] },
];

describe('filterNavGroups', () => {
  it('returns all groups for a blank search', () => {
    expect(filterNavGroups(groups, '  ')).toEqual(groups);
  });
  it('matches case-insensitively and trims groups to matching items', () => {
    expect(filterNavGroups(groups, 'HIST')).toEqual([{ title: 'Personal', items: [{ name: 'Chat history' }] }]);
  });
  it('drops groups with no match', () => {
    expect(filterNavGroups(groups, 'zzz')).toEqual([]);
  });
});
