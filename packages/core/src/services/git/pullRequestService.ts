/**
 * The pull-request workflow of one repository folder, independent of the hosting service and of
 * any app: what can be done here, a suggested title, push-then-create, checks, merge when ready.
 * Git and the hosting CLIs are reached through an injected `CliRunner`.
 */
import type { PrDraftInput } from './prDraft.js';
import { detectGitHost, isSafeBranchName, newPullRequestUrl, type GitHostKind, type GitRemote } from './gitHost.js';
import {
  GitHostError, draftFromCommits, summarizeChecks, validatePullRequestText,
  type CheckRun, type ChecksSummary, type CliRunner, type GitHostCapabilities, type GitHostPort, type PullRequest,
} from './pullRequests.js';

export interface PullRequestDeps {
  run: CliRunner;
  adapter(kind: GitHostKind, remote: GitRemote): GitHostPort | null;
  /** The user's answers for self-hosted servers (host name to kind). */
  knownHosts?: Readonly<Record<string, GitHostKind>> | (() => Readonly<Record<string, GitHostKind>>);
}

export interface PullRequestStatus {
  /** `api`: FlexCrew can create and watch the pull request. `browser`: it can push and open the host's page. `none`: nothing can be done here, see `reason`. */
  mode: 'api' | 'browser' | 'none';
  reason?: string;
  hostKind?: GitHostKind;
  host?: string;
  branch?: string;
  base?: string;
  pullRequest: PullRequest | null;
  checks: ChecksSummary | null;
  capabilities: GitHostCapabilities;
}

const NO_CAPABILITIES: GitHostCapabilities = { checks: false, failedLog: false, reviewComments: false, autoMerge: false };

export interface RepositoryInfo {
  remote: GitRemote;
  branch: string;
  base: string;
}

async function gitText(run: CliRunner, cwd: string, args: readonly string[]): Promise<string | null> {
  const result = await run('git', args, { cwd });
  return result.code === 0 ? result.stdout.trim() : null;
}

/** The repository's "origin" remote, whatever is checked out. Throws `GitHostError` in words for the user. */
export async function originRemote(cwd: string, deps: Pick<PullRequestDeps, 'run' | 'knownHosts'>): Promise<GitRemote> {
  if ((await gitText(deps.run, cwd, ['rev-parse', '--is-inside-work-tree'])) !== 'true') throw new GitHostError('This folder is not a Git repository.');
  const url = await gitText(deps.run, cwd, ['remote', 'get-url', 'origin']);
  if (!url) throw new GitHostError('This repository has no remote named "origin" to push to.');
  const remote = detectGitHost(url, typeof deps.knownHosts === 'function' ? deps.knownHosts() : deps.knownHosts);
  if (!remote) throw new GitHostError('FlexCrew does not understand the address of the "origin" remote.');
  return remote;
}

/** Remote, current branch and the branch pull requests go into. Throws `GitHostError` in words for the user. */
export async function repositoryInfo(cwd: string, deps: Pick<PullRequestDeps, 'run' | 'knownHosts'>): Promise<RepositoryInfo> {
  const remote = await originRemote(cwd, deps);
  const branch = await gitText(deps.run, cwd, ['symbolic-ref', '--short', '-q', 'HEAD']);
  if (!branch) throw new GitHostError('No branch is checked out. Create a branch for your changes first.');
  if (!isSafeBranchName(branch)) throw new GitHostError('The branch name has characters FlexCrew cannot pass on safely.');
  const head = await gitText(deps.run, cwd, ['symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD']);
  const base = head?.startsWith('origin/') && isSafeBranchName(head.slice(7)) ? head.slice(7) : 'main';
  return { remote, branch, base };
}

/** What can be done for the branch in `cwd`, with its pull request and checks when there is one. Never throws. */
export async function pullRequestStatus(cwd: string, deps: PullRequestDeps): Promise<PullRequestStatus> {
  let info: RepositoryInfo;
  try {
    info = await repositoryInfo(cwd, deps);
  } catch (error) {
    return { mode: 'none', reason: error instanceof Error ? error.message : String(error), pullRequest: null, checks: null, capabilities: NO_CAPABILITIES };
  }
  const common = { hostKind: info.remote.kind, host: info.remote.host, branch: info.branch, base: info.base };
  if (info.branch === info.base) {
    return { ...common, mode: 'none', reason: `You are on ${info.base}. Create a branch for your changes to open a pull request.`, pullRequest: null, checks: null, capabilities: NO_CAPABILITIES };
  }
  const adapter = deps.adapter(info.remote.kind, info.remote);
  if (!adapter) return { ...common, mode: 'browser', pullRequest: null, checks: null, capabilities: NO_CAPABILITIES };
  const availability = await adapter.availability(cwd);
  // Without the host's tool the branch can still be pushed and the page opened.
  if (!availability.ok) return { ...common, mode: 'browser', reason: availability.reason, pullRequest: null, checks: null, capabilities: NO_CAPABILITIES };
  try {
    const pullRequest = await adapter.findPullRequest(cwd, info.branch);
    const checks = pullRequest && adapter.capabilities.checks ? summarizeChecks(await adapter.getChecks(cwd, pullRequest)) : null;
    return { ...common, mode: 'api', pullRequest, checks, capabilities: adapter.capabilities };
  } catch (error) {
    return { ...common, mode: 'api', reason: error instanceof Error ? error.message : String(error), pullRequest: null, checks: null, capabilities: adapter.capabilities };
  }
}

/** Suggested title and description from the commits that are on the branch and not on its base. */
export async function suggestPullRequestText(cwd: string, deps: Pick<PullRequestDeps, 'run' | 'knownHosts'>): Promise<{ title: string; body: string }> {
  const info = await repositoryInfo(cwd, deps);
  const log = (await gitText(deps.run, cwd, ['log', '--format=%s', '--max-count=50', `origin/${info.base}..HEAD`]))
    ?? (await gitText(deps.run, cwd, ['log', '--format=%s', '--max-count=1', 'HEAD']))
    ?? '';
  return draftFromCommits(info.branch, log.split('\n').reverse());
}

/** What the assistant needs to draft the text: the branch's commit subjects (oldest first) and a diff summary. */
export async function pullRequestDraftInput(cwd: string, deps: Pick<PullRequestDeps, 'run' | 'knownHosts'>): Promise<PrDraftInput> {
  const info = await repositoryInfo(cwd, deps);
  const log = (await gitText(deps.run, cwd, ['log', '--format=%s', '--max-count=50', `origin/${info.base}..HEAD`])) ?? '';
  const stat = (await gitText(deps.run, cwd, ['diff', '--stat', '--no-color', `origin/${info.base}...HEAD`])) ?? '';
  return { branch: info.branch, base: info.base, subjects: log.split('\n').filter(Boolean).reverse(), stat };
}

export type CreatePullRequestResult =
  | { status: 'created'; pullRequest: PullRequest }
  /** The branch was pushed; the host's page has to be used to finish (`url` may be the repository page). */
  | { status: 'open-page'; url: string };

/**
 * Push the current branch and open a pull request for it. This is the user's own action (they
 * pressed the button and edited the text). Throws `GitHostError` in words for the user.
 */
export async function createPullRequest(cwd: string, input: { title: unknown; body: unknown; draft?: unknown }, deps: PullRequestDeps): Promise<CreatePullRequestResult> {
  const text = validatePullRequestText(input);
  const info = await repositoryInfo(cwd, deps);
  if (info.branch === info.base) throw new GitHostError(`You are on ${info.base}. Create a branch for your changes first.`);
  if ((await gitText(deps.run, cwd, ['rev-list', '--count', `origin/${info.base}..HEAD`])) === '0') throw new GitHostError('This branch has no commits that are not already on ' + info.base + '. Commit your changes first.');
  const pushed = await deps.run('git', ['push', '--set-upstream', 'origin', `refs/heads/${info.branch}:refs/heads/${info.branch}`], { cwd });
  if (pushed.code !== 0) throw new GitHostError(`The branch could not be pushed: ${pushed.stderr.trim().split('\n').slice(-3).join(' ').slice(0, 400) || 'git push failed.'}`);

  const adapter = deps.adapter(info.remote.kind, info.remote);
  const available = adapter ? await adapter.availability(cwd) : { ok: false as const, reason: '' };
  if (!adapter || !available.ok) return { status: 'open-page', url: newPullRequestUrl(info.remote, info.branch, info.base) ?? info.remote.webUrl };
  const existing = await adapter.findPullRequest(cwd, info.branch);
  if (existing?.state === 'open') return { status: 'created', pullRequest: existing };
  return { status: 'created', pullRequest: await adapter.createPullRequest(cwd, { ...text, head: info.branch, base: info.base, draft: input.draft === true }) };
}

/** Turn on the host's own "merge when ready". Only ever called from the user's click. */
export async function enableMergeWhenReady(cwd: string, deps: PullRequestDeps): Promise<PullRequest> {
  const info = await repositoryInfo(cwd, deps);
  const adapter = deps.adapter(info.remote.kind, info.remote);
  if (!adapter?.capabilities.autoMerge) throw new GitHostError('This host has no "merge when ready" FlexCrew can turn on.');
  const pullRequest = await adapter.findPullRequest(cwd, info.branch);
  if (!pullRequest || pullRequest.state !== 'open') throw new GitHostError('There is no open pull request for this branch.');
  await adapter.enableAutoMerge(cwd, pullRequest);
  return { ...pullRequest, autoMerge: true };
}

export interface PullRequestEvidence {
  pullRequest: PullRequest;
  failing: Array<{ check: CheckRun; log: string }>;
  comments: Awaited<ReturnType<GitHostPort['listReviewComments']>>;
}

/** Failing checks (with the end of their logs) and review comments of the branch's open pull request; null when there is none. */
export async function pullRequestEvidence(cwd: string, deps: PullRequestDeps): Promise<PullRequestEvidence | null> {
  const info = await repositoryInfo(cwd, deps);
  const adapter = deps.adapter(info.remote.kind, info.remote);
  if (!adapter || !(await adapter.availability(cwd)).ok) return null;
  const pullRequest = await adapter.findPullRequest(cwd, info.branch);
  if (!pullRequest || pullRequest.state !== 'open') return null;
  const checks = adapter.capabilities.checks ? await adapter.getChecks(cwd, pullRequest) : [];
  const failing: PullRequestEvidence['failing'] = [];
  // A few logs are enough to act on; the rest are named by the next poll.
  for (const check of checks.filter(entry => entry.state === 'failing').slice(0, 3)) {
    failing.push({ check, log: adapter.capabilities.failedLog ? await adapter.getFailedLog(cwd, check) : '' });
  }
  const comments = adapter.capabilities.reviewComments ? await adapter.listReviewComments(cwd, pullRequest) : [];
  return { pullRequest, failing, comments };
}

/** The repository's adapter when its host's tool is ready to use; throws `GitHostError` in words for the user otherwise. */
async function readyAdapter(cwd: string, deps: PullRequestDeps): Promise<{ remote: GitRemote; adapter: GitHostPort }> {
  const remote = await originRemote(cwd, deps);
  const adapter = deps.adapter(remote.kind, remote);
  if (!adapter) throw new GitHostError('FlexCrew cannot read pull requests on this host.');
  const availability = await adapter.availability(cwd);
  if (!availability.ok) throw new GitHostError(availability.reason);
  return { remote, adapter };
}

/**
 * One pull request of the repository in `cwd` by its number, whatever branch is checked out.
 * Null when the host has none with that number or its adapter cannot look one up by number.
 * Throws `GitHostError` when the host cannot be asked.
 */
export async function pullRequestByNumber(cwd: string, number: number, deps: PullRequestDeps): Promise<{ remote: GitRemote; pullRequest: PullRequest | null }> {
  const { remote, adapter } = await readyAdapter(cwd, deps);
  return { remote, pullRequest: adapter.getPullRequest ? await adapter.getPullRequest(cwd, number) : null };
}

export interface PullRequestFeedback {
  pullRequest: PullRequest;
  checks: CheckRun[];
  /** Failing checks with the end of their logs (the first few). */
  failing: Array<{ check: CheckRun; log: string }>;
  comments: Awaited<ReturnType<GitHostPort['listReviewComments']>>;
  /** What this host cannot report (no checks, no review comments, …). */
  unavailable: string[];
}

/**
 * Checks, the end of failed logs and review comments of one pull request of the repository in
 * `cwd`, in any state. Read only. Throws `GitHostError` in words for the user.
 */
export async function pullRequestFeedback(cwd: string, number: number, deps: PullRequestDeps): Promise<PullRequestFeedback> {
  const { adapter } = await readyAdapter(cwd, deps);
  if (!adapter.getPullRequest) throw new GitHostError('FlexCrew cannot look up a pull request by number on this host.');
  const pullRequest = await adapter.getPullRequest(cwd, number);
  if (!pullRequest) throw new GitHostError(`There is no pull request #${number} in this repository.`);
  const unavailable: string[] = [];
  const checks = adapter.capabilities.checks ? await adapter.getChecks(cwd, pullRequest) : (unavailable.push('checks'), []);
  const failing: PullRequestFeedback['failing'] = [];
  for (const check of checks.filter(entry => entry.state === 'failing').slice(0, 3)) {
    failing.push({ check, log: adapter.capabilities.failedLog ? await adapter.getFailedLog(cwd, check) : '' });
  }
  if (!adapter.capabilities.failedLog && failing.length) unavailable.push('failed logs');
  const comments = adapter.capabilities.reviewComments ? await adapter.listReviewComments(cwd, pullRequest) : (unavailable.push('review comments'), []);
  return { pullRequest, checks, failing, comments, unavailable };
}
