import { describe, expect, it } from 'vitest';
import { testFolderOf } from './testFolder.js';

describe('testFolderOf', () => {
  it('uses the chat\'s own folder on the machine for a chat that works there, whatever the local Code folder is', () => {
    expect(testFolderOf({ remote: { folder: '/srv/app' }, codeWorkspaceFolder: '/Users/me/other-project' })).toBe('/srv/app');
    // Once the chat has a worktree there, its remote folder is that worktree.
    expect(testFolderOf({ remote: { folder: '/srv/app/.flexcrew/worktrees/code-1' }, worktree: { enabled: true, path: '/srv/app/.flexcrew/worktrees/code-1' }, codeWorkspaceFolder: '/local' })).toBe('/srv/app/.flexcrew/worktrees/code-1');
  });

  it('uses the worktree of a local chat that has one, else the Code folder', () => {
    expect(testFolderOf({ worktree: { enabled: true, path: '/p/.flexcrew/worktrees/code-1' }, codeWorkspaceFolder: '/p' })).toBe('/p/.flexcrew/worktrees/code-1');
    expect(testFolderOf({ worktree: { enabled: false, path: null }, codeWorkspaceFolder: '/p' })).toBe('/p');
    expect(testFolderOf({ codeWorkspaceFolder: null })).toBeNull();
  });
});
