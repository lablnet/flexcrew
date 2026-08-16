import { isSafeBranchName, type GitRemote } from '../gitHost.js';
import { GitHostError, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';

const API = 'https://api.bitbucket.org/2.0';
const NO_TOKEN = 'Bitbucket has no command-line sign-in FlexCrew can use. Create a repository or workspace access token (pull requests: read and write) and paste it in the pull request bar, or set BITBUCKET_ACCESS_TOKEN before starting FlexCrew.';

function parse(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GitHostError(`Bitbucket returned ${what} FlexCrew could not read.`);
  }
}

/** A value inside a curl config file's double quotes (`-K -`), so the token and body never reach the process list. */
export function curlQuote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
}

function pullRequest(value: unknown): PullRequest {
  const raw = (value ?? {}) as Record<string, unknown>;
  const links = (raw.links ?? {}) as { html?: { href?: unknown } };
  if (typeof raw.id !== 'number' || typeof links.html?.href !== 'string') throw new GitHostError('Bitbucket returned a pull request FlexCrew could not read.');
  const branchOf = (side: unknown) => String(((side as { branch?: { name?: unknown } })?.branch?.name) ?? '');
  const state = String(raw.state);
  return {
    number: raw.id,
    url: links.html.href,
    title: String(raw.title ?? ''),
    state: state === 'MERGED' ? 'merged' : state === 'DECLINED' || state === 'SUPERSEDED' ? 'closed' : 'open',
    draft: raw.draft === true,
    head: branchOf(raw.source),
    base: branchOf(raw.destination),
    autoMerge: false,
  };
}

const STATUS: Record<string, CheckState> = { SUCCESSFUL: 'passing', FAILED: 'failing', STOPPED: 'failing', INPROGRESS: 'pending' };

/**
 * Bitbucket Cloud over its REST API, called with `curl`. Bitbucket has no official command-line
 * tool, so the access token comes from `token()` (the host supplies it) and travels on curl's
 * stdin config, never in an argument. Bitbucket cannot merge by itself when checks pass.
 */
export function createBitbucketAdapter(run: CliRunner, remote: Pick<GitRemote, 'owner' | 'repo'>, token: () => string | undefined): GitHostPort {
  const repo = `${API}/repositories/${encodeURIComponent(remote.owner)}/${encodeURIComponent(remote.repo)}`;
  const call = async (cwd: string, request: { url: string; method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string>; accept?: string }, what: string): Promise<string> => {
    const secret = token();
    if (!secret) throw new GitHostError(NO_TOKEN);
    const lines = [`url = ${curlQuote(request.url)}`, `header = ${curlQuote(`Authorization: Bearer ${secret}`)}`, `header = ${curlQuote(`Accept: ${request.accept ?? 'application/json'}`)}`];
    if (request.method === 'POST') lines.push('request = "POST"', `header = ${curlQuote('Content-Type: application/json')}`, `data = ${curlQuote(JSON.stringify(request.body ?? {}))}`);
    for (const [key, value] of Object.entries(request.query ?? {})) lines.push(`data-urlencode = ${curlQuote(`${key}=${value}`)}`);
    if (request.query && request.method !== 'POST') lines.push('get');
    // `-f` makes an HTTP error fail the command; `-sS` keeps the message but hides the progress meter.
    const result = await run('curl', ['-sS', '-f', '--max-time', '30', '-K', '-'], { cwd, input: `${lines.join('\n')}\n` });
    if (result.missing) throw new GitHostError('curl is not installed, and FlexCrew needs it to talk to Bitbucket.');
    if (result.code !== 0) throw new GitHostError(`${what}: ${result.stderr.trim().split('\n').slice(-2).join(' ').replace(secret, '***').slice(0, 300) || 'the request failed.'}`);
    return result.stdout;
  };

  return {
    kind: 'bitbucket-cloud',
    capabilities: { checks: true, failedLog: true, reviewComments: true, autoMerge: false },

    async availability() {
      return token() ? { ok: true } : { ok: false, reason: NO_TOKEN };
    },

    async findPullRequest(cwd, branch) {
      if (!isSafeBranchName(branch)) throw new GitHostError('That branch name cannot be used.');
      const page = parse(await call(cwd, {
        url: `${repo}/pullrequests`,
        query: { q: `source.branch.name = "${branch}"`, sort: '-updated_on', pagelen: '1', state: 'OPEN' },
      }, 'Could not look up the pull request'), 'pull requests') as { values?: unknown[] };
      if (page.values?.length) return pullRequest(page.values[0]);
      // Nothing open: the newest merged or declined one is still worth showing.
      const closed = parse(await call(cwd, {
        url: `${repo}/pullrequests`,
        query: { q: `source.branch.name = "${branch}" AND state != "OPEN"`, sort: '-updated_on', pagelen: '1' },
      }, 'Could not look up the pull request'), 'pull requests') as { values?: unknown[] };
      return closed.values?.length ? pullRequest(closed.values[0]) : null;
    },

    async createPullRequest(cwd, draft) {
      if (!isSafeBranchName(draft.head) || !isSafeBranchName(draft.base)) throw new GitHostError('That branch name cannot be used.');
      const created = await call(cwd, {
        url: `${repo}/pullrequests`,
        method: 'POST',
        body: { title: draft.title, description: draft.body, draft: draft.draft, source: { branch: { name: draft.head } }, destination: { branch: { name: draft.base } } },
      }, 'The pull request was not created');
      return pullRequest(parse(created, 'a pull request'));
    },

    async getChecks(cwd, pr) {
      const page = parse(await call(cwd, { url: `${repo}/pullrequests/${pr.number}/statuses`, query: { pagelen: String(PR_LIMITS.checks) } }, 'Could not read the checks'), 'checks') as { values?: unknown[] };
      return (page.values ?? []).map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return { id: `status:${String(raw.key)}`, name: String(raw.name ?? raw.key ?? 'check'), state: STATUS[String(raw.state)] ?? 'pending', url: typeof raw.url === 'string' ? raw.url : undefined };
      });
    },

    async listReviewComments(cwd, pr) {
      // Bitbucket has no "collaborator" label on a comment; the pull request's reviewers are who may be asked.
      const detail = parse(await call(cwd, { url: `${repo}/pullrequests/${pr.number}` }, 'Could not read the pull request'), 'a pull request') as { participants?: Array<{ role?: unknown; user?: { uuid?: unknown } }> };
      const trusted = new Set((detail.participants ?? []).filter(entry => entry?.role === 'REVIEWER').map(entry => String(entry.user?.uuid ?? '')));
      const page = parse(await call(cwd, { url: `${repo}/pullrequests/${pr.number}/comments`, query: { pagelen: String(PR_LIMITS.comments), sort: '-created_on' } }, 'Could not read the review comments'), 'review comments') as { values?: unknown[] };
      return (page.values ?? []).flatMap((entry): ReviewComment[] => {
        const raw = (entry ?? {}) as { id?: unknown; deleted?: unknown; content?: { raw?: unknown }; user?: { uuid?: unknown; display_name?: unknown }; inline?: { path?: unknown; to?: unknown } };
        if (raw.deleted === true || typeof raw.content?.raw !== 'string' || !raw.content.raw.trim()) return [];
        return [{
          id: String(raw.id),
          author: String(raw.user?.display_name ?? 'someone'),
          fromCollaborator: trusted.has(String(raw.user?.uuid ?? '')),
          body: raw.content.raw.slice(0, PR_LIMITS.commentChars),
          file: typeof raw.inline?.path === 'string' ? raw.inline.path : undefined,
          line: typeof raw.inline?.to === 'number' ? raw.inline.to : undefined,
        }];
      }).reverse();
    },

    /** The log of the failed step of a Pipelines build, found from the build number in the check's address. */
    async getFailedLog(cwd, check) {
      const build = /\/pipelines\/results\/(\d+)/.exec(check.url ?? '')?.[1];
      if (!build) return '';
      try {
        const found = parse(await call(cwd, { url: `${repo}/pipelines`, query: { q: `build_number = ${build}`, pagelen: '1' } }, 'Could not find the pipeline'), 'a pipeline') as { values?: Array<{ uuid?: unknown }> };
        const uuid = found.values?.[0]?.uuid;
        if (typeof uuid !== 'string') return '';
        const steps = parse(await call(cwd, { url: `${repo}/pipelines/${encodeURIComponent(uuid)}/steps`, query: { pagelen: '50' } }, 'Could not read the steps'), 'steps') as { values?: Array<{ uuid?: unknown; state?: { result?: { name?: unknown } } }> };
        const failed = (steps.values ?? []).find(step => step?.state?.result?.name === 'FAILED');
        if (typeof failed?.uuid !== 'string') return '';
        return (await call(cwd, { url: `${repo}/pipelines/${encodeURIComponent(uuid)}/steps/${encodeURIComponent(failed.uuid)}/log`, accept: '*/*' }, 'Could not read the step log')).slice(-PR_LIMITS.logChars);
      } catch {
        return '';
      }
    },

    async enableAutoMerge() {
      throw new GitHostError('Bitbucket cannot merge a pull request by itself when its checks pass. Merge it on Bitbucket.');
    },
  };
}
