import { type GitRemote } from '../gitHost.js';
import { jsonParserFor, assertPullRequestNumber, assertSafeBranch, cliFailureText, mapLimited } from './adapterUtils.js';
import { GitHostError, ISSUE_LIMITS, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';

const INSTALL = 'The Gitea CLI (tea) is not installed. Install it from https://gitea.com/gitea/tea, then run "tea login add".';
/** Gitea has no draft flag on older servers; a title prefix is its convention for "not ready". */
const DRAFT_PREFIX = 'WIP: ';

const json = jsonParserFor('Gitea');

function pullRequest(value: unknown): PullRequest {
  const raw = (value ?? {}) as Record<string, unknown>;
  if (typeof raw.number !== 'number' || typeof raw.html_url !== 'string') throw new GitHostError('Gitea returned a pull request FlexCrew could not read.');
  const title = String(raw.title ?? '');
  const head = (raw.head ?? {}) as Record<string, unknown>;
  const base = (raw.base ?? {}) as Record<string, unknown>;
  return {
    number: raw.number,
    url: raw.html_url,
    title,
    state: raw.merged === true ? 'merged' : raw.state === 'closed' ? 'closed' : 'open',
    draft: raw.draft === true || /^\s*(wip|draft)\s*[:\]]/i.test(title) || /^\s*\[(wip|draft)\]/i.test(title),
    head: String(head.ref ?? ''),
    base: String(base.ref ?? ''),
    autoMerge: false,
  };
}

/** The host name of an address (never a substring match, so `evilgitea.com` is not `gitea.com`). */
function hostOf(address: string): string {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

const STATUS: Record<string, CheckState> = { success: 'passing', failure: 'failing', error: 'failing', warning: 'failing', pending: 'pending' };

/**
 * Gitea, Forgejo and Codeberg through the `tea` command-line tool, which keeps the user's sign-in.
 * Every call is `tea api` with an explicit repository path, so nothing depends on how tea prints.
 */
export function createGiteaAdapter(run: CliRunner, remote: Pick<GitRemote, 'owner' | 'repo' | 'host'>): GitHostPort {
  const repo = `repos/${encodeURIComponent(remote.owner)}/${encodeURIComponent(remote.repo)}`;
  const api = async (cwd: string, args: readonly string[], what: string) => {
    const result = await run('tea', ['api', ...args], { cwd });
    if (result.missing) throw new GitHostError(INSTALL);
    if (result.code !== 0) throw new GitHostError(cliFailureText(what, result.stderr, 'tea failed.'));
    return result.stdout;
  };

  return {
    kind: 'gitea',
    capabilities: { issues: true, checks: true, failedLog: true, reviewComments: true, autoMerge: true },

    async availability(cwd) {
      const result = await run('tea', ['logins', 'list', '--output', 'json'], { cwd });
      if (result.missing) return { ok: false, reason: INSTALL };
      if (result.code !== 0) return { ok: false, reason: 'The Gitea CLI is not ready. Run "tea login add" in a terminal.' };
      const logins = json(result.stdout || '[]', 'its sign-ins');
      const signedIn = Array.isArray(logins) && logins.some(entry => hostOf(String((entry as { url?: unknown })?.url ?? '')) === remote.host.toLowerCase());
      return signedIn ? { ok: true } : { ok: false, reason: `The Gitea CLI is not signed in to ${remote.host}. Run "tea login add" in a terminal.` };
    },

    async findPullRequest(cwd, branch) {
      assertSafeBranch(branch);
      const list = json(await api(cwd, [`${repo}/pulls?state=all&sort=recentupdate&limit=50`], 'Could not look up the pull request'), 'pull requests');
      const match = (Array.isArray(list) ? list : []).find(entry => ((entry as { head?: { ref?: unknown } })?.head?.ref) === branch);
      return match ? pullRequest(match) : null;
    },

    async getPullRequest(cwd, number) {
      assertPullRequestNumber(number);
      return pullRequest(json(await api(cwd, [`${repo}/pulls/${number}`], 'Could not look up the pull request'), 'a pull request'));
    },

    async createPullRequest(cwd, draft) {
      assertSafeBranch(draft.head);
      assertSafeBranch(draft.base);
      // `-f` sends a literal string field; the value is never read as a file or a flag.
      const created = await api(cwd, ['-X', 'POST', `${repo}/pulls`, '-f', `head=${draft.head}`, '-f', `base=${draft.base}`, '-f', `title=${draft.draft ? DRAFT_PREFIX : ''}${draft.title}`, '-f', `body=${draft.body}`], 'The pull request was not created');
      return pullRequest(json(created, 'a pull request'));
    },

    async getChecks(cwd, pr) {
      const detail = (json(await api(cwd, [`${repo}/pulls/${pr.number}`], 'Could not read the pull request'), 'a pull request') ?? {}) as { head?: { sha?: unknown } };
      const sha = detail.head?.sha;
      if (typeof sha !== 'string' || !/^[0-9a-f]{7,64}$/i.test(sha)) return [];
      const status = (json(await api(cwd, [`${repo}/commits/${sha}/status?limit=${PR_LIMITS.checks}`], 'Could not read the checks'), 'checks') ?? {}) as { statuses?: unknown };
      return (Array.isArray(status.statuses) ? status.statuses : []).map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return { id: `status:${String(raw.id)}`, name: String(raw.context ?? 'check'), state: STATUS[String(raw.status)] ?? 'pending', url: typeof raw.target_url === 'string' && raw.target_url ? raw.target_url : undefined };
      });
    },

    async listReviewComments(cwd, pr) {
      const reviews = json(await api(cwd, [`${repo}/pulls/${pr.number}/reviews?limit=${PR_LIMITS.reviews}`], 'Could not read the reviews'), 'reviews');
      // Whoever may be added as a collaborator can be asked; a 404 or any failure means "not one". One question per person.
      const collaborators = new Map<string, Promise<boolean>>();
      const isCollaborator = (login: string): Promise<boolean> => {
        if (!login) return Promise.resolve(false);
        let known = collaborators.get(login);
        if (!known) {
          known = (async () => {
            try {
              const permission = json(await api(cwd, [`${repo}/collaborators/${encodeURIComponent(login)}/permission`], 'Could not read the collaborator'), 'a permission') as { permission?: unknown };
              return ['write', 'admin', 'owner'].includes(String(permission?.permission));
            } catch {
              return false;
            }
          })();
          collaborators.set(login, known);
        }
        return known;
      };
      // Reviews are read a few at a time (each is a round trip over ssh); the order of the result is the order of the reviews.
      const perReview = await mapLimited((Array.isArray(reviews) ? reviews : []).slice(-PR_LIMITS.reviews), 4, async (review): Promise<ReviewComment[]> => {
        const raw = (review ?? {}) as Record<string, unknown>;
        const author = String((raw.user as { login?: unknown } | undefined)?.login ?? 'someone');
        const trusted = await isCollaborator(author);
        const found: ReviewComment[] = [];
        // A review's own text (a request for changes) comes before its line comments.
        if (typeof raw.body === 'string' && raw.body.trim() && ['REQUEST_CHANGES', 'COMMENT'].includes(String(raw.state))) {
          found.push({ id: `review:${String(raw.id)}`, author, fromCollaborator: trusted, body: raw.body.slice(0, PR_LIMITS.commentChars) });
        }
        if (typeof raw.comments_count === 'number' && raw.comments_count > 0 && typeof raw.id === 'number') {
          const lines = json(await api(cwd, [`${repo}/pulls/${pr.number}/reviews/${raw.id}/comments`], 'Could not read the review comments'), 'review comments');
          for (const entry of Array.isArray(lines) ? lines : []) {
            const line = (entry ?? {}) as Record<string, unknown>;
            found.push({
              id: String(line.id), author, fromCollaborator: trusted,
              body: String(line.body ?? '').slice(0, PR_LIMITS.commentChars),
              file: typeof line.path === 'string' ? line.path : undefined,
              line: typeof line.position === 'number' && line.position > 0 ? line.position : undefined,
            });
          }
        }
        return found;
      });
      const out = perReview.flat();
      return out.slice(-PR_LIMITS.comments);
    },

    /** Gitea Actions (1.24 or newer): the log of the first failed job of the run the check points to. Older servers give nothing. */
    async getFailedLog(cwd, check) {
      const run = /\/actions\/runs\/(\d+)/.exec(check.url ?? '')?.[1];
      if (!run) return '';
      try {
        const jobs = json(await api(cwd, [`${repo}/actions/runs/${run}/jobs`], 'Could not read the jobs'), 'jobs') as { jobs?: Array<{ id?: unknown; conclusion?: unknown }> };
        const failed = (jobs.jobs ?? []).find(job => job?.conclusion === 'failure');
        if (typeof failed?.id !== 'number') return '';
        return (await api(cwd, [`${repo}/actions/jobs/${failed.id}/logs`], 'Could not read the job log')).slice(-PR_LIMITS.logChars);
      } catch {
        return '';
      }
    },

    async listIssues(cwd, options) {
      const list = json(await api(cwd, [`${repo}/issues?type=issues&state=open&limit=${ISSUE_LIMITS.list}${options?.label ? `&labels=${encodeURIComponent(options.label)}` : ''}`], 'Could not read the issues'), 'issues');
      return (Array.isArray(list) ? list : []).flatMap(entry => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return typeof raw.number === 'number' && typeof raw.html_url === 'string' ? [{ number: raw.number, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.html_url }] : [];
      });
    },

    async getIssue(cwd, number) {
      if (!Number.isInteger(number) || number < 1) throw new GitHostError('That is not an issue number.');
      const raw = (json(await api(cwd, [`${repo}/issues/${number}`], 'Could not read the issue'), 'an issue') ?? {}) as Record<string, unknown>;
      if (typeof raw.number !== 'number' || typeof raw.html_url !== 'string') throw new GitHostError('Gitea returned an issue FlexCrew could not read.');
      return { number: raw.number, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.html_url, body: String(raw.body ?? '').slice(0, ISSUE_LIMITS.bodyChars) };
    },

    async enableAutoMerge(cwd, pr) {
      await api(cwd, ['-X', 'POST', `${repo}/pulls/${pr.number}/merge`, '-f', 'Do=squash', '-f', 'merge_when_checks_succeed=true'], 'Merge when ready could not be turned on');
    },
  };
}
