import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AutomationStore } from '@flexcrew/core/services/schedule/automation.js';
import type { CliRunner, GitHostPort, IssueSummary, PullRequest } from '@flexcrew/core/services/git/pullRequests.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { createTriggeredRuns } from './triggeredRuns.js';

const task = (id: string, extra: Partial<ScheduledTask> = {}): ScheduledTask => ({ id, name: `Task ${id}`, prompt: 'Do the work.', frequency: 'manual', cron: '', agentMode: 'cowork', enabled: true, createdAt: 't', workDir: '/r', ...extra });

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-trig-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function setup(options: { worktreeBranch?: string | null; spend?: { setCap(name: string, usd: number | null): void; usd(name: string): number } } = {}) {
  const timers: Array<() => void> = [];
  let timerStopped = false;
  let issues: IssueSummary[] = [];
  let openPr: PullRequest | null = null;
  const created: boolean[] = [];
  const run: CliRunner = async (_command, args) => {
    const line = args.join(' ');
    const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' });
    if (line.includes('--is-inside-work-tree')) return ok('true');
    if (line.includes('remote get-url')) return ok('git@github.com:a/b.git');
    if (line.includes('symbolic-ref --short -q HEAD')) return ok('flexcrew/sched-x');
    if (line.includes('rev-list --count')) return ok('1');
    if (line.startsWith('push')) return ok('');
    return { code: 1, stdout: '', stderr: '' };
  };
  const PR: PullRequest = { number: 2, url: 'https://github.com/a/b/pull/2', title: 't', state: 'open', draft: true, head: 'x', base: 'main', autoMerge: false };
  const adapter: GitHostPort = {
    kind: 'github', capabilities: { issues: true, checks: true, failedLog: true, reviewComments: true, autoMerge: true },
    availability: async () => ({ ok: true }),
    findPullRequest: async () => openPr,
    createPullRequest: async (_cwd, draft) => { created.push(draft.draft); return PR; },
    getChecks: async () => [], listReviewComments: async () => [], getFailedLog: async () => '', enableAutoMerge: async () => undefined,
    listIssues: async () => issues,
    getIssue: async (_cwd, number) => ({ number, title: `Issue ${number}`, url: 'u', body: 'details' }),
  };
  const store = new AutomationStore(path.join(dir, 'automation.json'));
  const runs = createTriggeredRuns({
    store, git: { run, adapter: kind => (kind === 'github' ? adapter : null) },
    enableWorktree: async () => (options.worktreeBranch === undefined ? 'flexcrew/sched-x' : options.worktreeBranch),
    spend: options.spend,
    every: action => { timers.push(action); return () => { timerStopped = true; }; },
  });
  return { runs, store, created, timers, stopped: () => timerStopped, PR, setIssues: (next: IssueSummary[]) => { issues = next; }, setOpenPr: (next: PullRequest | null) => { openPr = next; } };
}

describe('triggered runs', () => {
  it('saves valid options, refuses invalid ones, and leaves plain schedules alone', async () => {
    const { runs } = setup();
    runs.save('s1', { worktree: true, draftPullRequest: true, maxMinutes: 5 });
    expect(runs.get('s1')).toMatchObject({ worktree: true, draftPullRequest: true, maxMinutes: 5 });
    expect(runs.capMs(task('s1'))).toBe(300_000);
    expect(() => runs.save('s1', { draftPullRequest: true })).toThrow(/worktree/);
    runs.save('s2', {});
    expect(runs.get('s2')).toBeNull();
    expect(runs.prompt(task('s2'))).toBeNull();
    expect(runs.capMs(task('s2'))).toBeNull();
    await runs.prepareChat(task('s2'));
    expect(await runs.finish(task('s2'), '/r')).toBeNull();
  });
  it('moves the run into a worktree, tells the assistant the rules, and opens only a draft', async () => {
    const { runs, store, created } = setup();
    runs.save('s1', { worktree: true, draftPullRequest: true });
    await runs.prepareChat(task('s1'));
    expect(store.lastBranch('s1')).toBe('flexcrew/sched-x');
    expect(runs.prompt(task('s1'), 'EVENT')).toContain('Do not push and do not merge');
    expect(await runs.finish(task('s1'), '/r')).toBe('Draft pull request: https://github.com/a/b/pull/2');
    expect(created).toEqual([true]);
  });
  it('fails the run when the folder cannot have a worktree', async () => {
    const { runs } = setup({ worktreeBranch: null });
    runs.save('s1', { worktree: true });
    await expect(runs.prepareChat(task('s1'))).rejects.toThrow(/Git repository/);
  });
  it('does not start again while the previous run\'s pull request is open', async () => {
    const { runs, PR, setOpenPr } = setup();
    runs.save('s1', { worktree: true, draftPullRequest: true });
    expect(await runs.blockedReason(task('s1'))).toBeNull();
    await runs.prepareChat(task('s1'));
    setOpenPr(PR);
    expect(await runs.blockedReason(task('s1'))).toContain('still open');
    setOpenPr({ ...PR, state: 'merged' });
    expect(await runs.blockedReason(task('s1'))).toBeNull();
  });
  it('polls event triggers: baseline first, then one run per new issue, never while running or disabled', async () => {
    const { runs, setIssues } = setup();
    runs.save('s1', { trigger: { kind: 'issue-label', label: 'bug' }, worktree: true });
    runs.save('s2', { worktree: true });
    const started: Array<[string, string]> = [];
    const start = async (t: ScheduledTask, payload: string) => { started.push([t.id, payload]); };
    const tasks = [task('s1'), task('s2'), task('s3')];
    setIssues([{ number: 1, title: 'old', url: 'u' }]);
    expect(await runs.poll(tasks, () => false, start)).toBe(0);
    setIssues([{ number: 2, title: 'new', url: 'u' }, { number: 1, title: 'old', url: 'u' }]);
    expect(await runs.poll(tasks, () => true, start)).toBe(0);
    expect(await runs.poll([task('s1', { enabled: false })], () => false, start)).toBe(0);
    expect(await runs.poll(tasks, () => false, start)).toBe(1);
    expect(started).toHaveLength(1);
    expect(started[0]![0]).toBe('s1');
    expect(started[0]![1]).toContain('Issue #2, as written on the host');
    expect(await runs.poll(tasks, () => false, start)).toBe(0);
  });
});

describe('spending cap of a run', () => {
  it('gives the chat its cap, stops the run when the cap is reached, and takes the cap away at the end', () => {
    const caps: Array<[string, number | null]> = [];
    let used = 0;
    const { runs, timers, stopped } = setup({ spend: { setCap: (name, usd) => caps.push([name, usd]), usd: () => used } });
    runs.save('s1', { worktree: true, maxUsd: 2 });
    let over = 0;
    const done = runs.watchSpend(task('s1'), 'chat-1', () => { over += 1; });
    expect(caps).toEqual([['chat-1', 2]]);
    timers[0]!();
    expect(over).toBe(0);
    used = 2.01;
    timers[0]!();
    expect(over).toBe(1);
    done();
    expect(caps.at(-1)).toEqual(['chat-1', null]);
    expect(stopped()).toBe(true);
  });

  it('does nothing without a cap', () => {
    const caps: unknown[] = [];
    const { runs, timers } = setup({ spend: { setCap: (...args) => caps.push(args), usd: () => 99 } });
    runs.save('s2', { worktree: true });
    runs.watchSpend(task('s2'), 'chat-2', () => undefined)();
    expect(caps).toEqual([]);
    expect(timers).toEqual([]);
  });
});

