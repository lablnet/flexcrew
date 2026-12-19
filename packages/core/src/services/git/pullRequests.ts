/**
 * Pull requests, checks and review comments behind one port, so the app does not care whether the
 * repository lives on GitHub or GitLab. Adapters live in `adapters/`; this file holds the port,
 * the shared shapes and the pure rules on top of them.
 */
import type { GitHostKind } from './gitHost.js';

export const ISSUE_LIMITS = { list: 30, titleChars: 250, bodyChars: 12_000 } as const;

export const PR_LIMITS = { titleChars: 250, bodyChars: 20_000, logChars: 6_000, checks: 100, comments: 100, reviews: 30, commentChars: 2_000 } as const;

export interface PullRequest {
  number: number;
  url: string;
  title: string;
  state: 'open' | 'merged' | 'closed';
  draft: boolean;
  head: string;
  base: string;
  /** The host will merge it by itself once its conditions are met. */
  autoMerge: boolean;
}

export type CheckState = 'pending' | 'passing' | 'failing' | 'skipped';

export interface CheckRun {
  /** Stable for one run of one check; a re-run gets a new id. */
  id: string;
  name: string;
  state: CheckState;
  url?: string;
}

export interface ReviewComment {
  id: string;
  author: string;
  /** Written by someone with write access to the repository. Only these may trigger auto-fix. */
  fromCollaborator: boolean;
  body: string;
  file?: string;
  line?: number;
}

export interface IssueSummary {
  number: number;
  title: string;
  url: string;
}

export interface Issue extends IssueSummary {
  body: string;
}

export interface GitHostCapabilities {
  /** The host has issues FlexCrew can list and read. */
  issues?: boolean;
  checks: boolean;
  failedLog: boolean;
  reviewComments: boolean;
  autoMerge: boolean;
}

export type HostAvailability = { ok: true } | { ok: false; reason: string };

export interface PullRequestDraft {
  title: string;
  body: string;
  head: string;
  base: string;
  draft: boolean;
}

/** One hosting service. Every method works on the repository in `cwd`. */
export interface GitHostPort {
  readonly kind: GitHostKind;
  readonly capabilities: GitHostCapabilities;
  /** Whether the tool this adapter needs is installed and signed in, with a message when not. */
  availability(cwd: string): Promise<HostAvailability>;
  /** The open (or most recent) pull request of a branch, or null. */
  findPullRequest(cwd: string, branch: string): Promise<PullRequest | null>;
  /**
   * One pull request of this repository by its number, whatever branch is checked out (a chat
   * keeps track of every pull request it opened). Absent on a port that cannot look one up.
   */
  getPullRequest?(cwd: string, number: number): Promise<PullRequest | null>;
  createPullRequest(cwd: string, draft: PullRequestDraft): Promise<PullRequest>;
  getChecks(cwd: string, pullRequest: PullRequest): Promise<CheckRun[]>;
  listReviewComments(cwd: string, pullRequest: PullRequest): Promise<ReviewComment[]>;
  /** The end of a failed check's log; empty when the host has none. */
  getFailedLog(cwd: string, check: CheckRun): Promise<string>;
  enableAutoMerge(cwd: string, pullRequest: PullRequest): Promise<void>;
  /** Open issues, most recently updated first. Present when `capabilities.issues` is set. */
  listIssues?(cwd: string, options?: { label?: string }): Promise<IssueSummary[]>;
  getIssue?(cwd: string, number: number): Promise<Issue>;
}

export class GitHostError extends Error {}

/** Runs a command-line tool with an argument array (never a shell string). */
export type CliRunner = (command: string, args: readonly string[], options: { cwd: string; input?: string }) => Promise<{ code: number | null; stdout: string; stderr: string; missing?: boolean }>;

/** Validate what the user is about to send. Throws `GitHostError` with a message for them. */
export function validatePullRequestText(input: { title: unknown; body: unknown }): { title: string; body: string } {
  const title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim() : '';
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (!title) throw new GitHostError('Give the pull request a title.');
  if (title.length > PR_LIMITS.titleChars) throw new GitHostError(`Keep the title under ${PR_LIMITS.titleChars} characters.`);
  if (body.length > PR_LIMITS.bodyChars) throw new GitHostError(`Keep the description under ${PR_LIMITS.bodyChars} characters.`);
  return { title, body };
}

export interface ChecksSummary {
  state: 'none' | 'pending' | 'failing' | 'passing';
  total: number;
  failing: CheckRun[];
  pending: number;
  text: string;
}

/** One line for the UI plus the failing checks. A single failure decides the state. */
export function summarizeChecks(checks: readonly CheckRun[]): ChecksSummary {
  const counted = checks.filter(check => check.state !== 'skipped');
  const failing = counted.filter(check => check.state === 'failing');
  const pending = counted.filter(check => check.state === 'pending').length;
  const total = counted.length;
  if (total === 0) return { state: 'none', total, failing, pending, text: 'No checks' };
  if (failing.length) return { state: 'failing', total, failing, pending, text: `${failing.length} of ${total} check${total === 1 ? '' : 's'} failed` };
  if (pending) return { state: 'pending', total, failing, pending, text: `${pending} of ${total} check${total === 1 ? '' : 's'} running` };
  return { state: 'passing', total, failing, pending, text: `All ${total} check${total === 1 ? '' : 's'} passed` };
}

/** Title and description suggested from the branch's commits; the user edits them before sending. */
export function draftFromCommits(branch: string, subjects: readonly string[]): { title: string; body: string } {
  const clean = subjects.map(subject => subject.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const title = (clean.length === 1 ? clean[0]! : branch.split('/').pop()!.replace(/[-_]+/g, ' ').trim() || branch).slice(0, PR_LIMITS.titleChars);
  const body = clean.length > 1 ? clean.slice(0, 50).map(subject => `- ${subject}`).join('\n') : '';
  return { title: title.charAt(0).toUpperCase() + title.slice(1), body };
}
