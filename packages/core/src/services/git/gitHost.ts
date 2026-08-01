/**
 * Which Git hosting service a repository's remote belongs to. Pure: no network, no Node imports.
 * Plain Git cannot open a pull request or read CI on any host, so each kind gets its own adapter
 * (`pullRequests.ts`); a host we cannot name only gets "push, then open the web page".
 */

export type GitHostKind = 'github' | 'gitlab' | 'bitbucket-cloud' | 'bitbucket-server' | 'azure-devops' | 'gitea' | 'unknown';

export const GIT_HOST_KINDS: readonly GitHostKind[] = ['github', 'gitlab', 'bitbucket-cloud', 'bitbucket-server', 'azure-devops', 'gitea', 'unknown'];

export interface GitRemote {
  kind: GitHostKind;
  /** Host name, lower case, without port. */
  host: string;
  /** Owner, group path or `org/project` (Azure). */
  owner: string;
  repo: string;
  /** The repository's page. */
  webUrl: string;
}

/** The kinds a person can pick for a server FlexCrew could not name, with the words the picker shows. */
export const SELECTABLE_HOST_KINDS: ReadonlyArray<{ kind: Exclude<GitHostKind, 'unknown'>; label: string }> = [
  { kind: 'github', label: 'GitHub Enterprise' },
  { kind: 'gitlab', label: 'GitLab (self-hosted)' },
  { kind: 'gitea', label: 'Gitea or Forgejo' },
  { kind: 'azure-devops', label: 'Azure DevOps Server' },
  { kind: 'bitbucket-server', label: 'Bitbucket Server / Data Center' },
  { kind: 'bitbucket-cloud', label: 'Bitbucket Cloud' },
];

/** A host name as the saved answers store it: lower case, no port, no path. */
export function isHostName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(value);
}

/** Validate an answer to "what kind of server is this?". Throws a plain message for the user. */
export function parseHostKindAnswer(host: unknown, kind: unknown): { host: string; kind: Exclude<GitHostKind, 'unknown'> } {
  if (!isHostName(host)) throw new Error('That is not a server name.');
  const chosen = SELECTABLE_HOST_KINDS.find(entry => entry.kind === kind);
  if (!chosen) throw new Error('Choose one of the listed kinds of server.');
  return { host, kind: chosen.kind };
}

const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;
const SEGMENT = /^[A-Za-z0-9._~-]{1,200}$/;

/** Split a remote URL into host and path segments; null when it is not a remote we understand. */
function splitRemote(url: string): { host: string; segments: string[] } | null {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2000 || /[\s\0]/.test(trimmed)) return null;
  let host: string;
  let pathPart: string;
  const scp = /^(?:[A-Za-z0-9._-]+@)?([A-Za-z0-9.-]+):(?!\/\/)(.+)$/.exec(trimmed);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(parsed.protocol)) return null;
    host = parsed.hostname;
    pathPart = parsed.pathname;
  } else if (scp) {
    host = scp[1]!;
    pathPart = scp[2]!;
  } else {
    return null;
  }
  host = host.toLowerCase();
  if (!HOST.test(host)) return null;
  let segments: string[];
  try {
    segments = pathPart.replace(/\.git\/?$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (segments.length < 2 || !segments.every(segment => SEGMENT.test(segment) && segment !== '.' && segment !== '..')) return null;
  return { host, segments };
}

function kindOf(host: string, known: Readonly<Record<string, GitHostKind>>): GitHostKind {
  // What the user told us about a self-hosted server wins over every guess.
  const remembered = Object.prototype.hasOwnProperty.call(known, host) ? known[host] : undefined;
  if (remembered && GIT_HOST_KINDS.includes(remembered)) return remembered;
  if (host === 'github.com') return 'github';
  if (host === 'gitlab.com') return 'gitlab';
  if (host === 'bitbucket.org') return 'bitbucket-cloud';
  if (host === 'dev.azure.com' || host === 'ssh.dev.azure.com' || host.endsWith('.visualstudio.com')) return 'azure-devops';
  if (host === 'codeberg.org' || host === 'gitea.com') return 'gitea';
  return 'unknown';
}

/**
 * Identify the host of a remote URL. `known` holds the user's answers for self-hosted servers
 * (host name to kind). Returns null for something that is not a remote repository URL.
 */
export function detectGitHost(remoteUrl: string, known: Readonly<Record<string, GitHostKind>> = {}): GitRemote | null {
  const split = splitRemote(remoteUrl);
  if (!split) return null;
  const { host } = split;
  let segments = split.segments;
  const kind = kindOf(host, known);
  if (kind === 'azure-devops') {
    // https://dev.azure.com/org/project/_git/repo and git@ssh.dev.azure.com:v3/org/project/repo
    segments = segments.filter(segment => segment !== '_git' && segment !== 'v3');
    if (segments.length < 3) return null;
    const [org, project, repo] = segments.slice(-3) as [string, string, string];
    return { kind, host: 'dev.azure.com', owner: `${org}/${project}`, repo, webUrl: `https://dev.azure.com/${org}/${project}/_git/${repo}` };
  }
  if (kind === 'bitbucket-server') {
    // https://host/scm/PROJECT/repo.git and ssh://git@host:7999/PROJECT/repo.git
    segments = segments.filter(segment => segment !== 'scm');
    if (segments.length < 2) return null;
    const [project, repo] = segments.slice(-2) as [string, string];
    return { kind, host, owner: project, repo, webUrl: `https://${host}/projects/${project}/repos/${repo}` };
  }
  const repo = segments[segments.length - 1]!;
  const owner = segments.slice(0, -1).join('/');
  return { kind, host, owner, repo, webUrl: `https://${host}/${owner}/${repo}` };
}

const BRANCH = /^(?!-)[A-Za-z0-9._/+@-]{1,250}$/;

/** A branch name safe to pass as an argument and to put in a URL. */
export function isSafeBranchName(name: string): boolean {
  return BRANCH.test(name) && !name.includes('..') && !name.endsWith('/') && !name.endsWith('.lock');
}

/**
 * The host's "open a pull request" page for a pushed branch, or null when we do not know where
 * that page is (the caller then opens the repository page).
 */
export function newPullRequestUrl(remote: GitRemote, head: string, base: string): string | null {
  if (!isSafeBranchName(head) || !isSafeBranchName(base)) return null;
  const h = encodeURIComponent(head);
  const b = encodeURIComponent(base);
  switch (remote.kind) {
    case 'github': return `${remote.webUrl}/compare/${b}...${h}?expand=1`;
    case 'gitlab': return `${remote.webUrl}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${h}&merge_request%5Btarget_branch%5D=${b}`;
    case 'bitbucket-cloud': return `${remote.webUrl}/pull-requests/new?source=${h}&dest=${b}`;
    case 'bitbucket-server': return `${remote.webUrl}/pull-requests?create&sourceBranch=${h}&targetBranch=${b}`;
    case 'azure-devops': return `${remote.webUrl}/pullrequestcreate?sourceRef=${h}&targetRef=${b}`;
    case 'gitea': return `${remote.webUrl}/compare/${b}...${h}`;
    default: return null;
  }
}
