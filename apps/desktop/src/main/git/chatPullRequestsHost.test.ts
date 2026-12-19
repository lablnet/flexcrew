import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ChatPullRequestStore } from '@flexcrew/core/services/git/chatPullRequestStore.js';
import type { CliRunner, GitHostPort, PullRequest } from '@flexcrew/core/services/git/pullRequests.js';
import { CHAT_PR_POLL, createChatPullRequestsHost, type ChatRepository } from './chatPullRequestsHost.js';

const pr = (number: number, extra: Partial<PullRequest> = {}): PullRequest => ({
  number, url: `https://github.com/acme/app/pull/${number}`, title: `Change ${number}`, state: 'open', draft: false, head: `feat/${number}`, base: 'main', autoMerge: false, ...extra,
});

function setup(options: { origin?: string; offline?: boolean; file?: string } = {}) {
  const file = options.file ?? join(mkdtempSync(join(tmpdir(), 'chat-pr-host-')), 'prs.json');
  const store = new ChatPullRequestStore(file);
  let clock = new Date('2026-12-16T10:00:00.000Z');
  let originReads = 0;
  const onHost = new Map<number, PullRequest>([[12, pr(12)], [13, pr(13)]]);
  const asked: number[] = [];
  const changed: string[] = [];
  const opened: string[] = [];
  let origin = options.origin ?? 'git@github.com:acme/app.git';
  let offline = options.offline ?? false;
  const run: CliRunner = async (_command, args) => {
    if (args[0] === 'rev-parse') return { code: 0, stdout: 'true', stderr: '' };
    if (args[0] === 'remote') { originReads += 1; return { code: 0, stdout: origin, stderr: '' }; }
    return { code: 1, stdout: '', stderr: '' };
  };
  const adapter: GitHostPort = {
    kind: 'github', capabilities: { checks: true, failedLog: false, reviewComments: true, autoMerge: true },
    availability: async () => (offline ? { ok: false, reason: 'offline' } : { ok: true }),
    findPullRequest: async () => null, createPullRequest: async () => pr(1),
    getPullRequest: async (_cwd, number) => { asked.push(number); return onHost.get(number) ?? null; },
    getChecks: async () => [{ id: 'c', name: 'build', state: 'passing' }], listReviewComments: async () => [], getFailedLog: async () => '', enableAutoMerge: async () => undefined,
  };
  const repo: ChatRepository = { folder: '/repo', git: { run, adapter: () => adapter } };
  let openChat: string | null = 'code-1';
  const host = createChatPullRequestsHost({
    store,
    repositoryOf: name => (name.startsWith('code-') ? repo : null),
    openChat: () => openChat,
    changed: name => changed.push(name),
    openExternal: url => opened.push(url),
    now: () => clock,
  });
  return {
    host, store, file, onHost, asked, changed, opened,
    originReads: () => originReads,
    advance: (ms: number) => { clock = new Date(clock.getTime() + ms); },
    setOrigin: (value: string) => { origin = value; },
    setOffline: (value: boolean) => { offline = value; },
    setOpenChat: (value: string | null) => { openChat = value; },
  };
}

describe('chat pull requests host', () => {
  it('links what a command that opened a pull request printed, and reads its state', async () => {
    const { host, changed, asked } = setup();
    await host.noteToolResult({ sessionName: 'code-1', toolName: 'run_shell', input: { command: 'gh pr create --fill' }, output: 'https://github.com/acme/app/pull/12\n' });
    expect(host.list('code-1')).toMatchObject([{ number: 12, title: 'Change 12', state: 'open', source: 'detected', branch: 'feat/12' }]);
    expect(changed).toContain('code-1');
    expect(asked).toEqual([12]);
  });

  it('ignores other repositories, reading commands, and chats without a folder', async () => {
    const { host } = setup();
    await host.noteToolResult({ sessionName: 'code-1', toolName: 'run_shell', input: { command: 'gh pr create' }, output: 'https://github.com/evil/app/pull/12' });
    await host.noteToolResult({ sessionName: 'code-1', toolName: 'run_shell', input: { command: 'cat notes.md' }, output: 'https://github.com/acme/app/pull/12' });
    await host.noteToolResult({ sessionName: 'chat-1', toolName: 'run_shell', input: { command: 'gh pr create' }, output: 'https://github.com/acme/app/pull/12' });
    expect(host.all()).toEqual({});
  });

  it('does not link a detected address the host does not know', async () => {
    const { host, changed } = setup();
    await host.noteToolResult({ sessionName: 'code-1', toolName: 'run_shell', input: { command: 'gh pr create' }, output: 'https://github.com/acme/app/pull/99999' });
    expect(host.all()).toEqual({});
    expect(changed).toEqual([]);
  });

  it('shows the same pull requests after the app is restarted (a new host over the same file)', async () => {
    const first = setup();
    first.host.rememberCreated('code-1', pr(12));
    first.host.rememberBranchStatus('code-1', { pullRequest: pr(13, { state: 'merged' }) });
    const restarted = setup({ file: first.file });
    expect(restarted.host.list('code-1').map(entry => [entry.number, entry.state, entry.source])).toEqual([[12, 'open', 'created'], [13, 'merged', 'branch']]);
    expect(Object.keys(restarted.host.all())).toEqual(['code-1']);
    // A day later the open one is read again; the merged one is not asked about.
    restarted.advance(24 * 3600_000);
    restarted.onHost.set(12, pr(12, { state: 'merged' }));
    await restarted.host.refresh('code-1');
    expect(restarted.host.list('code-1').find(entry => entry.number === 12)?.state).toBe('merged');
    expect(restarted.asked).toEqual([12]);
  });

  it('reads the origin once for a few minutes, then again', async () => {
    const { host, originReads, advance } = setup();
    const call = { sessionName: 'code-1', toolName: 'run_shell', input: { command: 'gh pr create' }, output: 'https://github.com/acme/app/pull/12' };
    // The host's own lookup reads the origin once per call; the cached read is the extra one.
    const readsFor = async () => { const before = originReads(); await host.noteToolResult(call); return originReads() - before; };
    expect(await readsFor()).toBe(2);
    expect(await readsFor()).toBe(1);
    advance(CHAT_PR_POLL.remoteTtlMs + 1);
    expect(await readsFor()).toBe(2);
  });

  it('keeps several pull requests per chat, and the bar\'s branch and create', () => {
    const { host } = setup();
    host.rememberBranchStatus('code-1', { pullRequest: pr(12) });
    host.rememberCreated('code-1', pr(13, { draft: true }));
    host.rememberBranchStatus('code-1', { pullRequest: null });
    expect(host.list('code-1').map(entry => [entry.number, entry.source, entry.state])).toEqual([[12, 'branch', 'open'], [13, 'created', 'draft']]);
  });

  it('lets the user link by number or address of the chat\'s repository only', async () => {
    const { host } = setup();
    expect((await host.linkByUser('code-1', '#13')).map(entry => entry.number)).toEqual([13]);
    expect((await host.linkByUser('code-1', 'https://github.com/acme/app/pull/12/files')).map(entry => entry.number)).toEqual([13, 12]);
    await expect(host.linkByUser('code-1', 'https://github.com/other/app/pull/12')).rejects.toThrow(/not in this chat's repository/);
    await expect(host.linkByUser('code-1', '99')).rejects.toThrow(/no pull request #99/);
    await expect(host.linkByUser('code-1', 'hello')).rejects.toThrow(/address/);
    await expect(host.linkByUser('code-1', 42)).rejects.toThrow();
    await expect(host.linkByUser('chat-1', '12')).rejects.toThrow(/no project folder/);
    expect(host.list('code-1').every(entry => entry.source === 'linked')).toBe(true);
  });

  it('opens and unlinks only what the chat has, and forgets a deleted chat', async () => {
    const { host, opened } = setup();
    host.rememberCreated('code-1', pr(12));
    host.open('code-1', 'https://github.com/acme/app/pull/12');
    expect(opened).toEqual(['https://github.com/acme/app/pull/12']);
    expect(() => host.open('code-1', 'https://evil.example/')).toThrow();
    expect(() => host.open('code-2', 'https://github.com/acme/app/pull/12')).toThrow();
    expect(host.unlink('code-1', 'https://github.com/acme/app/pull/12')).toEqual([]);
    host.rememberCreated('code-1', pr(13));
    host.forget('code-1');
    expect(host.list('code-1')).toEqual([]);
  });

  it('polls the open chat every time and others now and then; a failed read keeps what was known', async () => {
    const { host, onHost, asked, setOffline, setOpenChat } = setup();
    host.rememberCreated('code-1', pr(12));
    host.rememberCreated('code-2', pr(13));
    onHost.set(12, pr(12, { state: 'merged' }));
    onHost.set(13, pr(13, { state: 'closed' }));
    await host.poll();
    expect(host.list('code-1')[0]?.state).toBe('merged');
    expect(host.list('code-2')[0]?.state).toBe('open');
    for (let index = 1; index < CHAT_PR_POLL.othersEvery; index++) await host.poll();
    expect(host.list('code-2')[0]?.state).toBe('closed');
    // Merged and closed ones are not asked about again.
    asked.length = 0;
    for (let index = 0; index < CHAT_PR_POLL.othersEvery; index++) await host.poll();
    expect(asked).toEqual([]);

    host.rememberCreated('code-3', pr(14));
    setOpenChat('code-3');
    setOffline(true);
    await host.poll();
    expect(host.list('code-3')[0]?.state).toBe('open');
  });

  it('does not read numbers of another repository when the folder\'s origin changed', async () => {
    const { host, onHost, setOrigin } = setup();
    host.rememberCreated('code-1', pr(12));
    onHost.set(12, pr(12, { state: 'merged', url: 'https://github.com/other/app/pull/12' }));
    setOrigin('git@github.com:other/app.git');
    await host.refresh('code-1');
    expect(host.list('code-1')[0]?.state).toBe('open');
    await expect(host.feedback('code-1', 'https://github.com/acme/app/pull/12')).rejects.toThrow();
  });

  it('gives the agent feedback only for the chat\'s own pull requests', async () => {
    const { host } = setup();
    host.rememberCreated('code-1', pr(12));
    const feedback = await host.feedback('code-1', 'https://github.com/acme/app/pull/12');
    expect(feedback.checks).toHaveLength(1);
    expect(feedback.unavailable).toEqual([]);
    await expect(host.feedback('code-1', 'https://github.com/acme/app/pull/13')).rejects.toThrow(/not linked/);
    await expect(host.feedback('code-2', 'https://github.com/acme/app/pull/12')).rejects.toThrow(/not linked/);
  });
});
