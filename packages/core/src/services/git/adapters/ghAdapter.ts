import { jsonParserFor, assertPullRequestNumber, assertSafeBranch, cliFailureText } from './adapterUtils.js';
import { GitHostError, ISSUE_LIMITS, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';

const PR_FIELDS = 'number,url,title,state,isDraft,headRefName,baseRefName,autoMergeRequest';
/** GitHub's own word for "this person can push to the repository". */
const COLLABORATOR = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const json = jsonParserFor('GitHub');

function pullRequest(value: unknown): PullRequest {
  const raw = (value ?? {}) as Record<string, unknown>;
  if (typeof raw.number !== 'number' || typeof raw.url !== 'string') throw new GitHostError('GitHub returned a pull request FlexCrew could not read.');
  const state = String(raw.state).toUpperCase();
  return {
    number: raw.number,
    url: raw.url,
    title: String(raw.title ?? ''),
    state: state === 'MERGED' ? 'merged' : state === 'CLOSED' ? 'closed' : 'open',
    draft: raw.isDraft === true,
    head: String(raw.headRefName ?? ''),
    base: String(raw.baseRefName ?? ''),
    autoMerge: !!raw.autoMergeRequest,
  };
}

const BUCKETS: Record<string, CheckState> = { pass: 'passing', fail: 'failing', cancel: 'failing', pending: 'pending', skipping: 'skipped' };

/** GitHub and GitHub Enterprise through the `gh` command-line tool (it holds the user's sign-in). */
export function createGhAdapter(run: CliRunner): GitHostPort {
  const gh = async (cwd: string, args: readonly string[], input?: string) => {
    const result = await run('gh', args, { cwd, input });
    if (result.missing) throw new GitHostError('The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, then run "gh auth login".');
    return result;
  };
  const failed = (stderr: string, what: string) => new GitHostError(cliFailureText(what, stderr, 'gh failed.'));

  return {
    kind: 'github',
    capabilities: { issues: true, checks: true, failedLog: true, reviewComments: true, autoMerge: true },

    async availability(cwd) {
      const result = await run('gh', ['auth', 'status'], { cwd });
      if (result.missing) return { ok: false, reason: 'The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, then run "gh auth login".' };
      return result.code === 0 ? { ok: true } : { ok: false, reason: 'The GitHub CLI is not signed in. Run "gh auth login" in a terminal.' };
    },

    async findPullRequest(cwd, branch) {
      assertSafeBranch(branch);
      const result = await gh(cwd, ['pr', 'view', branch, '--json', PR_FIELDS]);
      if (result.code !== 0) {
        if (/no pull requests found/i.test(result.stderr)) return null;
        throw failed(result.stderr, 'Could not look up the pull request');
      }
      return pullRequest(json(result.stdout, 'a pull request'));
    },

    async getPullRequest(cwd, number) {
      assertPullRequestNumber(number);
      const result = await gh(cwd, ['pr', 'view', String(number), '--json', PR_FIELDS]);
      if (result.code !== 0) {
        if (/no pull requests? found|could not resolve to a pullrequest/i.test(result.stderr)) return null;
        throw failed(result.stderr, 'Could not look up the pull request');
      }
      return pullRequest(json(result.stdout, 'a pull request'));
    },

    async createPullRequest(cwd, draft) {
      assertSafeBranch(draft.head);
      assertSafeBranch(draft.base);
      // The body goes in on stdin so it is never part of a command line.
      const args = ['pr', 'create', '--title', draft.title, '--body-file', '-', '--base', draft.base, '--head', draft.head, ...(draft.draft ? ['--draft'] : [])];
      const created = await gh(cwd, args, draft.body);
      if (created.code !== 0) throw failed(created.stderr, 'The pull request was not created');
      const found = await this.findPullRequest(cwd, draft.head);
      if (!found) throw new GitHostError('The pull request was created but could not be read back.');
      return found;
    },

    async getChecks(cwd, pr) {
      const result = await gh(cwd, ['pr', 'checks', String(pr.number), '--json', 'name,bucket,link,workflow']);
      // `gh pr checks` exits non-zero while checks run or fail, and still prints them.
      if (!result.stdout.trim()) {
        if (result.code === 0 || /no checks reported/i.test(result.stderr)) return [];
        throw failed(result.stderr, 'Could not read the checks');
      }
      const list = json(result.stdout, 'checks');
      if (!Array.isArray(list)) return [];
      return list.slice(0, PR_LIMITS.checks).map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        const link = typeof raw.link === 'string' ? raw.link : undefined;
        const name = [raw.workflow, raw.name].filter(part => typeof part === 'string' && part).join(' / ') || 'check';
        // The link names the run and job, so a re-run is a new id.
        return { id: link ?? name, name, state: BUCKETS[String(raw.bucket)] ?? 'pending', url: link };
      });
    },

    async listReviewComments(cwd, pr) {
      const result = await gh(cwd, ['api', `repos/{owner}/{repo}/pulls/${pr.number}/comments`, '--paginate']);
      if (result.code !== 0) throw failed(result.stderr, 'Could not read the review comments');
      const list = json(result.stdout, 'review comments');
      if (!Array.isArray(list)) return [];
      return list.slice(-PR_LIMITS.comments).map((entry): ReviewComment => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return {
          id: String(raw.id),
          author: String((raw.user as { login?: unknown } | undefined)?.login ?? 'someone'),
          fromCollaborator: COLLABORATOR.has(String(raw.author_association)),
          body: String(raw.body ?? '').slice(0, PR_LIMITS.commentChars),
          file: typeof raw.path === 'string' ? raw.path : undefined,
          line: typeof raw.line === 'number' ? raw.line : undefined,
        };
      });
    },

    async getFailedLog(cwd, check) {
      const match = /\/actions\/runs\/(\d+)(?:\/job\/(\d+))?/.exec(check.url ?? '');
      if (!match) return '';
      const args = ['run', 'view', match[1]!, '--log-failed', ...(match[2] ? ['--job', match[2]] : [])];
      const result = await gh(cwd, args);
      return result.code === 0 ? result.stdout.slice(-PR_LIMITS.logChars) : '';
    },

    async listIssues(cwd, options) {
      const result = await gh(cwd, ['issue', 'list', '--state', 'open', '--limit', String(ISSUE_LIMITS.list), '--json', 'number,title,url', ...(options?.label ? ['--label', options.label] : [])]);
      if (result.code !== 0) throw failed(result.stderr, 'Could not read the issues');
      const list = json(result.stdout, 'issues');
      return (Array.isArray(list) ? list : []).flatMap(entry => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return typeof raw.number === 'number' && typeof raw.url === 'string' ? [{ number: raw.number, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.url }] : [];
      });
    },

    async getIssue(cwd, number) {
      if (!Number.isInteger(number) || number < 1) throw new GitHostError('That is not an issue number.');
      const result = await gh(cwd, ['issue', 'view', String(number), '--json', 'number,title,body,url']);
      if (result.code !== 0) throw failed(result.stderr, 'Could not read the issue');
      const raw = (json(result.stdout, 'an issue') ?? {}) as Record<string, unknown>;
      if (typeof raw.number !== 'number' || typeof raw.url !== 'string') throw new GitHostError('GitHub returned an issue FlexCrew could not read.');
      return { number: raw.number, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.url, body: String(raw.body ?? '').slice(0, ISSUE_LIMITS.bodyChars) };
    },

    async enableAutoMerge(cwd, pr) {
      const result = await gh(cwd, ['pr', 'merge', String(pr.number), '--auto', '--squash']);
      if (result.code !== 0) throw failed(result.stderr, 'Merge when ready could not be turned on');
    },
  };
}
