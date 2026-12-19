/**
 * Pull request addresses: reading one per host, finding them in a text, and matching them to a
 * repository. Pure, no Node imports (the renderer uses it). Only https addresses are recognised;
 * they are the only ones the app ever opens.
 */
import type { GitRemote } from './gitHost.js';

export const PR_URL_LIMITS = {
  urlChars: 500,
  /** Links taken from one text. */
  refsPerText: 10,
  /** Characters of a text that are searched for links. */
  scanChars: 200_000,
} as const;

/** Where a pull request lives: enough to match it to a repository and to open it. */
export interface PullRequestRef {
  /** Host name, lower case. */
  host: string;
  /** Owner, group path, `org/project` (Azure) or project key (Bitbucket Server), as `detectGitHost` names it. */
  owner: string;
  repo: string;
  number: number;
  /** The pull request's page, without anything after its number. */
  url: string;
}

const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;
const SEGMENT = /^[A-Za-z0-9._~-]{1,200}$/;
const NUMBER = /^[1-9][0-9]{0,8}$/;

function segmentsOf(pathname: string): string[] | null {
  try {
    const segments = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return segments.every(segment => SEGMENT.test(segment) && segment !== '.' && segment !== '..') ? segments : null;
  } catch {
    return null;
  }
}

/** The ref for `segments[0..end)` of a page, with `number` after them. */
function refOf(host: string, owner: string, repo: string, number: string, pagePath: string[]): PullRequestRef | null {
  if (!owner || !repo || !NUMBER.test(number)) return null;
  const url = `https://${host}/${pagePath.map(encodeURIComponent).join('/')}`;
  if (url.length > PR_URL_LIMITS.urlChars) return null;
  return { host, owner, repo: repo.replace(/\.git$/, ''), number: Number(number), url };
}

/**
 * Read a pull request (merge request) page address. Recognised: GitHub `/o/r/pull/N`, Gitea and
 * Forgejo `/o/r/pulls/N`, GitLab `/group/r/-/merge_requests/N`, Bitbucket Cloud
 * `/o/r/pull-requests/N`, Bitbucket Server `/projects/K/repos/r/pull-requests/N`, Azure DevOps
 * `/org/project/_git/r/pullrequest/N` (also on `org.visualstudio.com`). Anything after the number
 * (a tab, a query, an anchor) is dropped. Null for anything else, and for non-https addresses.
 */
export function parsePullRequestUrl(raw: string): PullRequestRef | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
  const host = parsed.hostname.toLowerCase();
  if (!HOST.test(host)) return null;
  const segments = segmentsOf(parsed.pathname);
  if (!segments) return null;

  // Azure DevOps: org/project/_git/repo/pullrequest/N, or project/_git/repo/pullrequest/N on org.visualstudio.com.
  const git = segments.indexOf('_git');
  if (git >= 0 && segments[git + 2]?.toLowerCase() === 'pullrequest') {
    const number = segments[git + 3] ?? '';
    const repo = segments[git + 1] ?? '';
    if (host === 'dev.azure.com' && git === 2) {
      return refOf('dev.azure.com', `${segments[0]}/${segments[1]}`, repo, number, segments.slice(0, git + 4));
    }
    if (host.endsWith('.visualstudio.com') && git === 1) {
      const org = host.slice(0, -'.visualstudio.com'.length);
      const ref = refOf(host, `${org}/${segments[0]}`, repo, number, segments.slice(0, git + 4));
      // Remotes on visualstudio.com are named by dev.azure.com (`detectGitHost`), so links match them.
      return ref && { ...ref, host: 'dev.azure.com' };
    }
    return null;
  }

  // Bitbucket Server / Data Center: projects/KEY/repos/repo/pull-requests/N
  if (segments[0] === 'projects' && segments[2] === 'repos' && segments[4] === 'pull-requests') {
    return refOf(host, segments[1] ?? '', segments[3] ?? '', segments[5] ?? '', segments.slice(0, 6));
  }

  // GitLab: group/sub/repo/-/merge_requests/N
  const dash = segments.indexOf('-');
  if (dash >= 2 && segments[dash + 1] === 'merge_requests') {
    return refOf(host, segments.slice(0, dash - 1).join('/'), segments[dash - 1]!, segments[dash + 2] ?? '', segments.slice(0, dash + 3));
  }

  // GitHub (pull), Gitea and Forgejo (pulls), Bitbucket Cloud (pull-requests): owner/repo/<word>/N
  if (segments.length >= 4 && ['pull', 'pulls', 'pull-requests'].includes(segments[2]!)) {
    return refOf(host, segments[0]!, segments[1]!, segments[3]!, segments.slice(0, 4));
  }
  return null;
}

/** Pull request links in a text (a command's output, a tool's result), each once, in order. */
export function pullRequestRefsIn(text: string): PullRequestRef[] {
  if (typeof text !== 'string' || !text) return [];
  const found = new Map<string, PullRequestRef>();
  for (const match of text.slice(0, PR_URL_LIMITS.scanChars).matchAll(/https:\/\/[^\s<>"'`()[\]{}|\\^]+/g)) {
    // Sentence punctuation after a link is not part of it.
    const ref = parsePullRequestUrl(match[0].replace(/[.,;:!?]+$/, ''));
    if (ref && !found.has(ref.url)) found.set(ref.url, ref);
    if (found.size >= PR_URL_LIMITS.refsPerText) break;
  }
  return [...found.values()];
}

/** Whether a pull request belongs to the repository of `remote` (host, owner and name; case does not matter). */
export function isSameRepository(ref: Pick<PullRequestRef, 'host' | 'owner' | 'repo'>, remote: Pick<GitRemote, 'host' | 'owner' | 'repo'>): boolean {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return same(ref.host, remote.host) && same(ref.owner, remote.owner) && same(ref.repo.replace(/\.git$/, ''), remote.repo.replace(/\.git$/, ''));
}

/** A short name for a pull request: `owner/repo#12`. */
export function pullRequestName(ref: Pick<PullRequestRef, 'owner' | 'repo' | 'number'>): string {
  return `${ref.owner}/${ref.repo}#${ref.number}`;
}
