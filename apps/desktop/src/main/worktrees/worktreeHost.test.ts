import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { WorktreeIndex } from '@flexcrew/core/services/worktree/worktreeIndex.js';
import { createWorktreeHost, type WorktreeChat } from './worktreeHost.js';

const hasGit = spawnSync('git', ['--version']).status === 0;
const run = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};

describe.runIf(hasGit)('worktree host', () => {
  let base: string;
  let repo: string;
  let chat: WorktreeChat | null;
  let reopened: Array<[string, string]>;
  let working: Set<string>;
  let clock: Date;
  let host: ReturnType<typeof createWorktreeHost>;

  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-wth-')));
    repo = path.join(base, 'project');
    fs.mkdirSync(repo);
    run(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
    run(repo, 'add', '.');
    run(repo, 'commit', '-q', '-m', 'first');
    chat = { sessionName: 'code-1', mode: 'build', codeFolder: repo, projectRoot: repo, processing: false, started: false };
    reopened = [];
    working = new Set();
    clock = new Date('2026-11-25T10:00:00Z');
    host = createWorktreeHost({
      index: new WorktreeIndex(path.join(base, 'home', 'worktrees.json')),
      current: () => chat,
      branchPrefix: () => 'feat',
      reopen: async (name, folder) => { reopened.push([name, folder]); chat = { ...chat!, projectRoot: folder }; },
      isWorking: name => working.has(name),
      now: () => clock,
    });
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  const open = (sessionName: string, over: Partial<WorktreeChat> = {}) => { chat = { sessionName, mode: 'build', codeFolder: repo, projectRoot: repo, processing: false, started: false, ...over }; };

  it('offers the toggle only for a Code chat in a Git repository', () => {
    expect(host.state()).toEqual({ available: true, enabled: false, branch: null, path: null });
    open('code-1', { codeFolder: base });
    clock = new Date(clock.getTime() + 10_000);
    expect(host.state().available).toBe(false);
    open('code-1', { codeFolder: null });
    expect(host.state().available).toBe(false);
    open('cowork-1', { mode: 'cowork' });
    expect(host.state().available).toBe(false);
    chat = null;
    expect(host.state().available).toBe(false);
  });

  it('turning it on creates the worktree and continues the chat there', async () => {
    const state = await host.enable();
    const expected = path.join(repo, '.flexcrew', 'worktrees', 'code-1');
    expect(state).toEqual({ available: true, enabled: true, branch: 'feat/code-1', path: expected });
    expect(reopened).toEqual([['code-1', expected]]);
    expect(run(expected, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/code-1');
    // Asking again changes nothing.
    await host.enable();
    expect(reopened).toHaveLength(1);
  });

  it('refuses while a task runs, for a chat that already worked in the project, and outside Code', async () => {
    open('code-1', { processing: true });
    await expect(host.enable()).rejects.toThrow(/Wait for the current task/);
    open('code-1', { started: true });
    await expect(host.enable()).rejects.toThrow(/Start a new chat/);
    open('code-1', { codeFolder: null });
    await expect(host.enable()).rejects.toThrow(/Choose a project folder/);
    open('code-1', { codeFolder: base });
    await expect(host.enable()).rejects.toThrow(/not a Git repository/);
    open('chat-1', { mode: 'chat' });
    await expect(host.enable()).rejects.toThrow(/Code chats/);
    expect(reopened).toEqual([]);
    expect(fs.existsSync(path.join(repo, '.flexcrew'))).toBe(false);
  });

  it('a chat finds its worktree again whatever folder is selected; other chats use the fallback', async () => {
    await host.enable();
    const worktree = path.join(repo, '.flexcrew', 'worktrees', 'code-1');
    expect(host.resolveFolder('code-1', '/somewhere/else')).toEqual({ folder: worktree, repoRoot: repo });
    expect(host.resolveFolder('code-2', '/somewhere/else')).toEqual({ folder: '/somewhere/else', repoRoot: null });
    // With the worktree chat open and another folder selected, the toggle still shows it on.
    open('code-1', { codeFolder: base, projectRoot: worktree });
    expect(host.state()).toMatchObject({ enabled: true, branch: 'feat/code-1' });
  });

  it('forgets a worktree that was deleted outside the app', async () => {
    await host.enable();
    fs.rmSync(path.join(repo, '.flexcrew', 'worktrees', 'code-1'), { recursive: true, force: true });
    expect(host.resolveFolder('code-1', repo)).toEqual({ folder: repo, repoRoot: null });
    open('code-2');
    expect(host.cleanup('code-1')).toEqual({ status: 'none' });
  });

  it('removes an untouched worktree, and asks before removing one that holds work', async () => {
    await host.enable();
    const worktree = path.join(repo, '.flexcrew', 'worktrees', 'code-1');
    // Not while it is the open chat or working.
    expect(() => host.cleanup('code-1')).toThrow(/Open another chat first/);
    open('code-2');
    working.add('code-1');
    expect(() => host.cleanup('code-1')).toThrow(/still working/);
    working.clear();

    fs.writeFileSync(path.join(worktree, 'draft.txt'), 'idea');
    const asked = host.cleanup('code-1');
    expect(asked.status).toBe('needs-confirmation');
    if (asked.status !== 'needs-confirmation') throw new Error('unreachable');
    expect(asked.lines.join('\n')).toContain('draft.txt');
    expect(fs.existsSync(worktree)).toBe(true);

    expect(host.cleanup('code-1', asked.work)).toEqual({ status: 'removed', branch: 'feat/code-1' });
    expect(fs.existsSync(worktree)).toBe(false);
    expect(host.cleanup('code-1')).toEqual({ status: 'none' });
    expect(host.resolveFolder('code-1', repo).folder).toBe(repo);
  });

  it('after 30 idle days removes empty worktrees and only reports those with work', async () => {
    await host.enable();
    open('code-2');
    await host.enable();
    fs.writeFileSync(path.join(repo, '.flexcrew', 'worktrees', 'code-2', 'kept.txt'), 'work');
    open('code-3');
    await host.enable();
    open('code-other');

    clock = new Date('2026-12-10T10:00:00Z');
    expect(host.sweepIdle()).toEqual({ removed: [], needConfirmation: [] });

    clock = new Date('2026-12-30T10:00:00Z');
    working.add('code-3');
    expect(host.sweepIdle()).toEqual({ removed: ['code-1'], needConfirmation: ['code-2'] });
    expect(fs.existsSync(path.join(repo, '.flexcrew', 'worktrees', 'code-1'))).toBe(false);
    expect(fs.existsSync(path.join(repo, '.flexcrew', 'worktrees', 'code-2', 'kept.txt'))).toBe(true);
    expect(fs.existsSync(path.join(repo, '.flexcrew', 'worktrees', 'code-3'))).toBe(true);
  });

  it('using a worktree resets its idle clock', async () => {
    await host.enable();
    open('code-other');
    clock = new Date('2026-12-20T10:00:00Z');
    host.resolveFolder('code-1', repo);
    clock = new Date('2026-12-30T10:00:00Z');
    expect(host.sweepIdle()).toEqual({ removed: [], needConfirmation: [] });
  });
});
