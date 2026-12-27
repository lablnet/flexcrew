import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChatPlace } from '@flexcrew/core/services/sessions/chatPlaces.js';
import { createChatPlacesHost } from './chatPlacesHost.js';

/** A folder on this computer, as the host stores it (with a drive letter on Windows). Remote folders stay as written. */
const local = (folder: string) => resolve(folder);

function setup(options: { worktrees?: Array<{ sessionName: string; repoRoot: string }>; remotes?: Record<string, { machine: string; folder: string }>; missing?: string[]; found?: Record<string, string>; failLookup?: boolean } = {}) {
  const data: Record<string, ChatPlace> = {};
  const calls = { lookups: [] as string[][], marked: 0 };
  const host = createChatPlacesHost({
    store: {
      get: name => data[name] ?? null,
      all: () => ({ ...data }),
      setFolder: (name, folder) => { data[name] = { ...data[name], folder }; },
      setParent: (child, parent, linkOptions) => { if (child === parent) throw new Error('same'); data[child] = { ...data[child], parent, ...(linkOptions?.nested ? { nested: true as const } : {}) }; },
      clearParent: child => { const { parent: _gone, ...rest } = data[child] ?? {}; data[child] = rest; },
      setGroup: (name, group) => { const { group: _was, ...rest } = data[name] ?? {}; data[name] = group ? { ...rest, group } : rest; },
      remove: name => { delete data[name]; },
    },
    appRoot: () => local('/home/app'),
    worktrees: () => options.worktrees ?? [],
    remotes: () => options.remotes ?? {},
    isDirectory: folder => !(options.missing ?? []).includes(folder),
    modeOf: name => (name.startsWith('code-') ? 'build' : name.split('-')[0]!),
    findFolders: async wanted => { calls.lookups.push([...wanted].sort()); if (options.failLookup) throw new Error('disk'); return options.found ?? {}; },
    backfilled: () => calls.marked > 0,
    markBackfilled: () => { calls.marked += 1; },
  });
  return { host, data, calls };
}

describe('chat places host', () => {
  it('remembers the folder a chat worked in', () => {
    const { host, data } = setup();
    host.record('code-1', 'build', local('/work/shop'));
    expect(data['code-1']).toEqual({ folder: local('/work/shop') });
  });

  it('records nothing for a chat without a folder, a kind without folders or a remote chat', () => {
    const { host, data } = setup({ remotes: { 'code-r': { machine: 'box', folder: '/srv/app' } } });
    host.record('code-1', 'build', local('/home/app'));
    host.record('chat-1', 'chat', local('/work/shop'));
    host.record('finance-1', 'finance', local('/work/shop'));
    host.record('code-r', 'build', local('/local/data'));
    expect(data).toEqual({});
  });

  it('records the repository for a chat in its own worktree', () => {
    const { host, data } = setup({ worktrees: [{ sessionName: 'code-w', repoRoot: local('/work/shop') }] });
    host.record('code-w', 'build', local('/work/shop/.flexcrew/worktrees/code-w'));
    expect(data['code-w']).toEqual({ folder: local('/work/shop') });
  });

  it('lists recorded folders, worktrees, remote chats and forks together', () => {
    const { host } = setup({
      worktrees: [{ sessionName: 'code-w', repoRoot: local('/work/shop') }, { sessionName: 'code-rw', repoRoot: '/srv/app' }],
      remotes: { 'code-r': { machine: 'box', folder: '/srv/other' }, 'code-rw': { machine: 'box', folder: '/srv/app/.flexcrew/worktrees/x' } },
    });
    host.record('code-1', 'build', local('/work/shop'));
    host.recordFork('code-1', 'code-w');
    expect(host.list()).toEqual({
      'code-1': { folder: local('/work/shop') },
      'code-w': { folder: local('/work/shop'), worktree: true, parent: 'code-1' },
      'code-r': { folder: '/srv/other', machine: 'box' },
      'code-rw': { folder: '/srv/app', worktree: true, machine: 'box' },
    });
  });

  it('restores only a folder that is still there', () => {
    const { host } = setup({ missing: [local('/work/gone')] });
    host.record('code-1', 'build', local('/work/shop'));
    host.record('code-2', 'build', local('/work/gone'));
    expect(host.folderToRestore('code-1')).toBe(local('/work/shop'));
    expect(host.folderToRestore('code-2')).toBeNull();
    expect(host.folderToRestore('code-3')).toBeNull();
  });

  it('never throws from record, a fork onto itself or forget', () => {
    const { host, data } = setup();
    expect(() => host.recordFork('code-1', 'code-1')).not.toThrow();
    host.record('code-1', 'build', local('/work/shop'));
    host.forget('code-1');
    expect(data).toEqual({});
  });

  it('gives older chats their project once, only where none is recorded', async () => {
    const { host, data, calls } = setup({
      worktrees: [{ sessionName: 'code-w', repoRoot: local('/work/repo') }],
      remotes: { 'code-r': { machine: 'box', folder: '/srv/app' } },
      found: { 'code-old': local('/work/shop'), 'code-w': local('/work/repo/.flexcrew/worktrees/code-w'), 'code-stray': local('/work/else') },
    });
    host.record('code-new', 'build', local('/work/now'));
    await host.backfillOnce(['code-old', 'code-new', 'code-w', 'code-r', 'chat-1', 'finance-1']);
    expect(calls.lookups).toEqual([['code-old', 'code-w']]);
    expect(data).toEqual({ 'code-new': { folder: local('/work/now') }, 'code-old': { folder: local('/work/shop') }, 'code-w': { folder: local('/work/repo') } });
    await host.backfillOnce(['code-other']);
    expect(calls.lookups).toHaveLength(1);
    expect(calls.marked).toBe(1);
  });

  it('does not mark the lookup done when it fails', async () => {
    const { host, calls } = setup({ failLookup: true });
    await expect(host.backfillOnce(['code-old'])).resolves.toBeUndefined();
    expect(calls.marked).toBe(0);
  });

  it('lets the user group chats and nest one under another of the same kind', () => {
    const { host, data } = setup();
    host.setGroup('code-1', 'Release');
    expect(host.list()['code-1']).toMatchObject({ group: 'Release' });
    host.nestUnder('code-2', 'code-1');
    expect(data['code-2']).toEqual({ parent: 'code-1' });
    host.nestUnder('code-2', null);
    expect(data['code-2']?.parent).toBeUndefined();
  });

  it('refuses to nest a chat under a chat of another kind', () => {
    const { host, data } = setup();
    expect(() => host.nestUnder('code-2', 'cowork-1')).toThrow(/same kind/);
    expect(data['code-2']).toBeUndefined();
  });

  it('keeps an agent-started chat marked as nested when the user moves it', () => {
    const { host, data } = setup();
    host.recordNested('code-1', 'code-3');
    host.nestUnder('code-3', 'code-2');
    expect(data['code-3']).toEqual({ parent: 'code-2', nested: true });
  });
});
