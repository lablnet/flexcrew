import { describe, expect, it } from 'vitest';
import { worktreeLossMessage, worktreeToggleView } from './worktree.js';

describe('worktree toggle', () => {
  it('is hidden when the folder cannot have a worktree', () => {
    expect(worktreeToggleView(undefined, false).visible).toBe(false);
    expect(worktreeToggleView({ available: false, enabled: false, branch: null, path: null }, false).visible).toBe(false);
  });

  it('is off by default and shows the branch once on', () => {
    expect(worktreeToggleView({ available: true, enabled: false, branch: null, path: null }, false)).toMatchObject({ visible: true, on: false, label: 'Worktree' });
    expect(worktreeToggleView({ available: true, enabled: false, branch: null, path: null }, true).label).toBe('Creating…');
    const on = worktreeToggleView({ available: true, enabled: true, branch: 'flexcrew/code-1', path: '/r/w' }, false);
    expect(on).toMatchObject({ visible: true, on: true, label: 'flexcrew/code-1' });
    expect(on.title).toContain('flexcrew/code-1');
  });

  it('lists what would be lost before removing a worktree', () => {
    const message = worktreeLossMessage({ status: 'needs-confirmation', branch: 'flexcrew/code-1', work: { uncommitted: ['a.txt'], unpushed: [] }, lines: ['1 file with changes that were never committed:', '  a.txt'] });
    expect(message.intro).toContain('flexcrew/code-1');
    expect(message.intro).toContain('for good');
    expect(message.lines).toEqual(['1 file with changes that were never committed:', '  a.txt']);
  });
});
