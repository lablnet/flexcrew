import { describe, expect, it } from 'vitest';
import type { CliRunner, GitHostPort, PullRequest, CheckRun } from '@flexcrew/core/services/git/pullRequests.js';
import { createPullRequestHost, type OpenCodeChat } from './pullRequestHost.js';

const PR: PullRequest = { number: 3, url: 'https://github.com/a/b/pull/3', title: 't', state: 'open', draft: false, head: 'feat/x', base: 'main', autoMerge: false };

function setup(options: { remote?: string; ask?: (prompt: string) => Promise<string>; archiveOnMerge?: boolean; statuses?: Array<[string, number | null]>; created?: Array<[string, number]> } = {}) {
  const archived: string[] = [];
  let open: OpenCodeChat | null = { sessionName: 'code-1', folder: '/r', processing: false };
  let checks: CheckRun[] = [];
  let existing: PullRequest | null = PR;
  const sent: Array<[string, string]> = [];
  const notes: string[] = [];
  const opened: string[] = [];
  const pushes: string[] = [];
  const remembered: Array<[string, string]> = [];
  const run: CliRunner = async (_command, args) => {
    const line = args.join(' ');
    const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' });
    if (line.includes('--is-inside-work-tree')) return ok('true');
    if (line.includes('remote get-url')) return ok(options.remote ?? 'git@github.com:a/b.git');
    if (line.includes('symbolic-ref --short -q HEAD')) return ok('feat/x');
    if (line.includes('rev-list --count')) return ok('1');
    if (line.startsWith('push')) { pushes.push(line); return ok(''); }
    return { code: 1, stdout: '', stderr: '' };
  };
  const adapter: GitHostPort = {
    kind: 'github',
    capabilities: { checks: true, failedLog: true, reviewComments: true, autoMerge: true },
    availability: async () => ({ ok: true }),
    findPullRequest: async () => existing,
    createPullRequest: async () => PR,
    getChecks: async () => checks,
    listReviewComments: async () => [],
    getFailedLog: async (_cwd, check) => `log of ${check.name}`,
    enableAutoMerge: async () => undefined,
  };
  const host = createPullRequestHost({
    git: { run, adapter: kind => (kind === 'github' ? adapter : null) },
    current: () => open,
    openExternal: url => opened.push(url),
    rememberHostKind: (host, kind) => { remembered.push([host, kind]); },
    sendToChat: (name, text) => sent.push([name, text]),
    notify: (_name, text) => notes.push(text),
    ask: options.ask,
    archiveOnMerge: () => options.archiveOnMerge === true,
    archive: async name => { archived.push(name); },
    onStatus: (name, status) => options.statuses?.push([name, status.pullRequest?.number ?? null]),
    onCreated: (name, created) => options.created?.push([name, created.number]),
  });
  return {
    archived, host, sent, notes, opened, pushes, remembered,
    setOpen: (next: OpenCodeChat | null) => { open = next; },
    fail: (id: string) => { checks = [{ id, name: `build ${id}`, state: 'failing' }]; },
    noPullRequest: () => { existing = null; },
    otherPullRequest: () => { existing = { ...PR, number: 4, url: 'https://github.com/a/b/pull/4', head: 'feat/y' }; },
    finish: (state: PullRequest['state']) => { existing = { ...PR, state }; },
  };
}

describe('pull request host: chat on another machine', () => {
  it('uses the chat\'s own Git and host CLI (the machine\'s), not this computer\'s', async () => {
    const asked: string[] = [];
    const remoteRun: CliRunner = async (command, args) => {
      const line = `${command} ${args.join(' ')}`;
      asked.push(line);
      if (line.includes('--is-inside-work-tree')) return { code: 0, stdout: 'true', stderr: '' };
      if (line.includes('remote get-url')) return { code: 0, stdout: 'git@github.com:a/b.git', stderr: '' };
      if (line.includes('symbolic-ref --short -q HEAD')) return { code: 0, stdout: 'feat/remote', stderr: '' };
      return { code: 1, stdout: '', stderr: '' };
    };
    const adapter: GitHostPort = {
      kind: 'github', capabilities: { checks: false, failedLog: false, reviewComments: false, autoMerge: false },
      availability: async () => ({ ok: true }), findPullRequest: async () => ({ ...PR, number: 99 }), createPullRequest: async () => PR,
      getChecks: async () => [], listReviewComments: async () => [], getFailedLog: async () => '', enableAutoMerge: async () => undefined,
    };
    const local = setup();
    const host = createPullRequestHost({
      git: { run: async () => { throw new Error('this computer must not be asked'); }, adapter: () => null },
      current: () => ({ sessionName: 'code-r', folder: '/srv/app', processing: false, git: { run: remoteRun, adapter: () => adapter } }),
      openExternal: () => undefined, rememberHostKind: () => undefined, sendToChat: () => undefined, notify: () => undefined,
    });
    const view = await host.status();
    expect(view.pullRequest?.number).toBe(99);
    expect(view.branch).toBe('feat/remote');
    expect(asked.some(line => line.includes('remote get-url'))).toBe(true);
    void local;
  });
});

describe('pull request host: self-hosted servers', () => {
  it('saves a valid answer for a host name and refuses anything else', async () => {
    const { host, remembered } = setup();
    await host.setHostKind('git.example.com', 'gitea');
    expect(remembered).toEqual([['git.example.com', 'gitea']]);
    await expect(host.setHostKind('Not A Host', 'gitea')).rejects.toThrow(/server name/);
    await expect(host.setHostKind('git.example.com', 'unknown')).rejects.toThrow(/Choose/);
    await expect(host.setHostKind('git.example.com', { toString: () => 'gitea' })).rejects.toThrow(/Choose/);
    expect(remembered).toHaveLength(1);
  });
});

describe('pull request host', () => {
  it('needs an open Code chat with a folder', async () => {
    const { host, setOpen } = setup();
    setOpen(null);
    await expect(host.status()).rejects.toThrow(/Code chats/);
    await expect(host.setAutoFix(true)).rejects.toThrow();
  });
  it('shows the status with the auto-fix switch, off by default', async () => {
    const { host } = setup();
    expect(await host.status()).toMatchObject({ mode: 'api', pullRequest: { number: 3 }, autoFix: false });
    expect((await host.setAutoFix(true)).autoFix).toBe(true);
    await expect(host.setAutoFix('yes')).rejects.toThrow();
  });
  it('refuses to create while the chat is working, and opens the page for a host without an adapter', async () => {
    const working = setup();
    working.setOpen({ sessionName: 'code-1', folder: '/r', processing: true });
    await expect(working.host.create({ title: 't', body: '' })).rejects.toThrow(/Wait/);
    expect(working.pushes).toEqual([]);
    const other = setup({ remote: 'https://bitbucket.org/a/b.git' });
    const { result } = await other.host.create({ title: 't', body: '' });
    expect(result.status).toBe('open-page');
    expect(other.opened).toEqual(['https://bitbucket.org/a/b/pull-requests/new?source=feat%2Fx&dest=main']);
  });
  it('auto-fix: off sends nothing; on sends each new failure once, to the chat that owns it', async () => {
    const { host, sent, fail } = setup();
    fail('1');
    expect(await host.poll()).toBe('idle');
    await host.setAutoFix(true);
    expect(await host.poll()).toBe('sent');
    expect(sent[0]![0]).toBe('code-1');
    expect(sent[0]![1]).toContain('log of build 1');
    expect(await host.poll()).toBe('idle');
    expect(sent).toHaveLength(1);
  });
  it('auto-fix waits while the chat works and does nothing without a pull request', async () => {
    const { host, sent, fail, setOpen, noPullRequest } = setup();
    fail('1');
    await host.setAutoFix(true);
    setOpen({ sessionName: 'code-1', folder: '/r', processing: true });
    expect(await host.poll()).toBe('idle');
    setOpen({ sessionName: 'code-1', folder: '/r', processing: false });
    noPullRequest();
    expect(await host.poll()).toBe('idle');
    expect(sent).toEqual([]);
  });
  it('auto-fix ends with a note when the pull request is merged or closed, and archives nothing', async () => {
    const { host, notes, sent, finish } = setup();
    await host.setAutoFix(true);
    finish('merged');
    expect(await host.poll()).toBe('stopped');
    expect(notes).toEqual(['The pull request was merged. You can archive this chat.']);
    expect(await host.poll()).toBe('idle');
    await host.setAutoFix(true);
    finish('closed');
    expect(await host.poll()).toBe('stopped');
    expect(notes.at(-1)).toBe('The pull request was closed.');
    expect(sent).toEqual([]);
  });
  it('archives the chat of a merged pull request only when that is turned on, with or without auto-fix, never for a closed one', async () => {
    const off = setup();
    off.finish('merged');
    expect(await off.host.poll()).toBe('idle');
    expect(off.archived).toEqual([]);

    const only = setup({ archiveOnMerge: true });
    expect(await only.host.poll()).toBe('idle');
    only.finish('closed');
    expect(await only.host.poll()).toBe('idle');
    only.finish('merged');
    expect(await only.host.poll()).toBe('stopped');
    expect(only.archived).toEqual(['code-1']);
    expect(only.notes[0]).toContain('archived');

    const both = setup({ archiveOnMerge: true });
    await both.host.setAutoFix(true);
    both.finish('merged');
    expect(await both.host.poll()).toBe('stopped');
    expect(both.archived).toEqual(['code-1']);
  });

  it('auto-fix stops after three tries, says so, and starts fresh when turned on again', async () => {
    const { host, sent, notes, fail } = setup();
    await host.setAutoFix(true);
    for (const id of ['1', '2', '3']) { fail(id); expect(await host.poll()).toBe('sent'); }
    fail('4');
    expect(await host.poll()).toBe('stopped');
    expect(notes[0]).toContain('tried 3 times');
    expect((await host.status())).toMatchObject({ autoFix: false, autoFixNote: expect.stringContaining('3 times') });
    expect(await host.poll()).toBe('idle');
    await host.setAutoFix(true);
    expect(await host.poll()).toBe('sent');
    expect(sent).toHaveLength(4);
  });
});

describe('pull request draft', () => {
  it('is the plain draft from the commits when no model is available', async () => {
    const { host } = setup();
    expect(await host.draft()).toMatchObject({ fromModel: false, title: 'X' });
  });
  it('uses the model\'s answer, falls back when it fails or answers badly, and never pushes', async () => {
    const good = setup({ ask: async () => '{"title":"Add the login form","body":"Adds it."}' });
    expect(await good.host.draft()).toEqual({ title: 'Add the login form', body: 'Adds it.', fromModel: true });
    const broken = setup({ ask: async () => { throw new Error('offline'); } });
    expect(await broken.host.draft()).toMatchObject({ fromModel: false, title: 'X' });
    const babble = setup({ ask: async () => 'sorry, I cannot' });
    expect(await babble.host.draft()).toMatchObject({ fromModel: false });
    expect([...good.pushes, ...broken.pushes, ...babble.pushes]).toEqual([]);
  });
});

describe('pull request host: several pull requests per chat', () => {
  it('auto-fix belongs to one pull request: a new branch\'s pull request starts with it off', async () => {
    const { host, sent, fail, otherPullRequest } = setup();
    await host.setAutoFix(true);
    otherPullRequest();
    fail('1');
    // The first look notices the branch now has another pull request and sends nothing.
    expect(await host.poll()).toBe('idle');
    expect(await host.poll()).toBe('idle');
    expect(sent).toEqual([]);
    expect((await host.status()).autoFix).toBe(false);
    await host.setAutoFix(true);
    expect(await host.poll()).toBe('sent');
  });

  it('tells the chat\'s pull request list about the branch\'s pull request and a created one', async () => {
    const statuses: Array<[string, number | null]> = [];
    const created: Array<[string, number]> = [];
    const { host, noPullRequest } = setup({ statuses, created });
    await host.status();
    noPullRequest();
    await host.create({ title: 'Add', body: '' });
    expect(statuses[0]).toEqual(['code-1', 3]);
    expect(created).toEqual([['code-1', 3]]);
  });
});
