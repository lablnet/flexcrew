import { describe, expect, it } from 'vitest';
import type { CliRunner } from '@flexcrew/core/services/git/pullRequests.js';
import { createGhAdapter } from '@flexcrew/core/services/git/adapters/ghAdapter.js';
import { createIssueHost } from './issueHost.js';

function setup(open: { folder: string; started: boolean; processing: boolean } | null, worktree: 'ok' | 'fails' = 'ok') {
  const slugs: string[] = [];
  const run: CliRunner = async (command, args) => {
    const line = `${command} ${args.join(' ')}`;
    const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' });
    if (line.includes('--is-inside-work-tree')) return ok('true');
    if (line.includes('remote get-url')) return ok('git@github.com:a/b.git');
    if (line.includes('symbolic-ref --short -q HEAD')) return ok('main');
    if (line.includes('auth status')) return ok('');
    if (line.includes('issue list')) return ok(JSON.stringify([{ number: 42, title: 'Login loops', url: 'https://github.com/a/b/issues/42' }]));
    if (line.includes('issue view 42')) return ok(JSON.stringify({ number: 42, title: 'Login loops', body: 'Steps', url: 'https://github.com/a/b/issues/42' }));
    return { code: 1, stdout: '', stderr: 'not found' };
  };
  const host = createIssueHost({
    git: { run, adapter: kind => (kind === 'github' ? createGhAdapter(run) : null) },
    current: () => open,
    enableWorktree: async slug => { slugs.push(slug); if (worktree === 'fails') throw new Error('not a repository'); return `flexcrew/${slug}`; },
  });
  return { host, slugs };
}

describe('issue host', () => {
  it('lists issues of the open Code chat and says why when there is none', async () => {
    expect(await setup({ folder: '/r', started: false, processing: false }).host.list()).toEqual([{ number: 42, title: 'Login loops', url: 'https://github.com/a/b/issues/42' }]);
    const closed = setup(null).host;
    expect(await closed.availability()).toMatchObject({ available: false });
    await expect(closed.list()).rejects.toThrow(/Code chats/);
  });
  it('gives a fresh chat a worktree named after the issue and returns the first message', async () => {
    const { host, slugs } = setup({ folder: '/r', started: false, processing: false });
    const start = await host.start(42);
    expect(slugs).toEqual(['42-login-loops']);
    expect(start.branch).toBe('flexcrew/42-login-loops');
    expect(start.prompt).toContain('Work on issue #42');
    expect(start.prompt).toContain('Steps');
  });
  it('leaves a used chat where it is, survives a failed worktree, and refuses while working', async () => {
    const used = setup({ folder: '/r', started: true, processing: false });
    expect((await used.host.start(42)).branch).toBeNull();
    expect(used.slugs).toEqual([]);
    expect((await setup({ folder: '/r', started: false, processing: false }, 'fails').host.start(42)).branch).toBeNull();
    await expect(setup({ folder: '/r', started: false, processing: true }).host.start(42)).rejects.toThrow(/Wait/);
    await expect(setup({ folder: '/r', started: false, processing: false }).host.start('42')).rejects.toThrow(/issue number/);
  });

  it('uses the chat\'s own git access (a chat on another machine) instead of the default one', async () => {
    const remoteCalls: string[] = [];
    const remote = { run: async (_c: string, args: readonly string[]) => { remoteCalls.push(args.join(' ')); return { code: 1, stdout: '', stderr: '' }; }, adapter: () => null };
    const { host } = setup({ folder: '/srv/app', started: false, processing: false, git: remote as never });
    expect(await host.availability()).toMatchObject({ available: false });
    expect(remoteCalls.length).toBeGreaterThan(0);
  });
});

