import { describe, expect, it } from 'vitest';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';
import { createChatRepositoryResolver } from './chatRepository.js';

const local = { id: 'local' } as unknown as PullRequestDeps;
const remoteGit = { id: 'remote' } as unknown as PullRequestDeps;

function resolver(overrides: Partial<Parameters<typeof createChatRepositoryResolver>[0]> = {}) {
  return createChatRepositoryResolver({
    remote: () => null, openCodeFolder: () => null, worktreePath: () => null, lastFolder: () => null, local, ...overrides,
  });
}

describe('chat repository resolver', () => {
  it('uses the machine for a remote chat, its worktree first', () => {
    const remote = { folder: '/srv/app', git: remoteGit };
    expect(resolver({ remote: () => remote })('a')).toEqual({ folder: '/srv/app', git: remoteGit });
    expect(resolver({ remote: () => remote, worktreePath: () => '/srv/wt' })('a')).toEqual({ folder: '/srv/wt', git: remoteGit });
  });
  it('prefers the open chat\'s live folder, then the worktree, then the last folder', () => {
    expect(resolver({ openCodeFolder: () => '/live', worktreePath: () => '/wt' })('a')?.folder).toBe('/live');
    expect(resolver({ worktreePath: () => '/wt', lastFolder: () => '/last' })('a')?.folder).toBe('/wt');
    expect(resolver({ lastFolder: () => '/last' })('a')).toEqual({ folder: '/last', git: local });
  });
  it('knows nothing of a chat that never had a folder', () => {
    expect(resolver()('a')).toBeNull();
  });
});
