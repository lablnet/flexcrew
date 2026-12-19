import { type GitRemote } from '../gitHost.js';
import { jsonParserFor, assertPullRequestNumber, assertSafeBranch } from './adapterUtils.js';
import { GitHostError, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';
import { createCurlCaller } from './curlApi.js';

const NO_TOKEN = 'Bitbucket Server has no command-line sign-in FlexCrew can use. Create a personal access token (projects and repositories: read and write) and paste it in the pull request bar, or set BITBUCKET_SERVER_TOKEN before starting FlexCrew.';

const parse = jsonParserFor('Bitbucket Server');

const STATUS: Record<string, CheckState> = { SUCCESSFUL: 'passing', FAILED: 'failing', INPROGRESS: 'pending' };

/**
 * Bitbucket Server and Data Center over REST 1.0, called with `curl` and a personal access token
 * (supplied by the host, sent on curl's stdin). The "project" is the remote's owner. There is no
 * "merge when ready" FlexCrew can turn on, and build logs live in the CI server, not here.
 */
export function createBitbucketServerAdapter(run: CliRunner, remote: Pick<GitRemote, 'owner' | 'repo' | 'host'>, token: () => string | undefined): GitHostPort {
  const repo = `https://${remote.host}/rest/api/1.0/projects/${encodeURIComponent(remote.owner)}/repos/${encodeURIComponent(remote.repo)}`;
  const call = createCurlCaller(run, token, NO_TOKEN);

  const pullRequest = (value: unknown): PullRequest => {
    const raw = (value ?? {}) as Record<string, unknown>;
    const links = (raw.links ?? {}) as { self?: Array<{ href?: unknown }> };
    const url = links.self?.[0]?.href;
    if (typeof raw.id !== 'number' || typeof url !== 'string') throw new GitHostError('Bitbucket Server returned a pull request FlexCrew could not read.');
    const branchOf = (side: unknown) => String(((side as { displayId?: unknown })?.displayId) ?? '');
    return {
      number: raw.id, url, title: String(raw.title ?? ''),
      state: raw.state === 'MERGED' ? 'merged' : raw.state === 'DECLINED' ? 'closed' : 'open',
      draft: raw.draft === true,
      head: branchOf(raw.fromRef), base: branchOf(raw.toRef), autoMerge: false,
    };
  };

  return {
    kind: 'bitbucket-server',
    capabilities: { checks: true, failedLog: false, reviewComments: true, autoMerge: false },

    async availability() {
      return token() ? { ok: true } : { ok: false, reason: NO_TOKEN };
    },

    async findPullRequest(cwd, branch) {
      assertSafeBranch(branch);
      const page = parse(await call(cwd, {
        url: `${repo}/pull-requests`,
        query: { at: `refs/heads/${branch}`, direction: 'OUTGOING', state: 'ALL', order: 'NEWEST', limit: '1' },
      }, 'Could not look up the pull request'), 'pull requests') as { values?: unknown[] };
      return page.values?.length ? pullRequest(page.values[0]) : null;
    },

    async getPullRequest(cwd, number) {
      assertPullRequestNumber(number);
      return pullRequest(parse(await call(cwd, { url: `${repo}/pull-requests/${number}` }, 'Could not look up the pull request'), 'a pull request'));
    },

    async createPullRequest(cwd, draft) {
      assertSafeBranch(draft.head);
      assertSafeBranch(draft.base);
      const repository = { slug: remote.repo, project: { key: remote.owner } };
      const created = await call(cwd, {
        url: `${repo}/pull-requests`, method: 'POST',
        body: {
          title: draft.title, description: draft.body, draft: draft.draft,
          fromRef: { id: `refs/heads/${draft.head}`, repository }, toRef: { id: `refs/heads/${draft.base}`, repository },
        },
      }, 'The pull request was not created');
      return pullRequest(parse(created, 'a pull request'));
    },

    async getChecks(cwd, pr) {
      const detail = parse(await call(cwd, { url: `${repo}/pull-requests/${pr.number}` }, 'Could not read the pull request'), 'a pull request') as { fromRef?: { latestCommit?: unknown } };
      const sha = detail.fromRef?.latestCommit;
      if (typeof sha !== 'string' || !/^[0-9a-f]{7,64}$/i.test(sha)) return [];
      const page = parse(await call(cwd, { url: `https://${remote.host}/rest/build-status/1.0/commits/${sha}`, query: { limit: String(PR_LIMITS.checks) } }, 'Could not read the checks'), 'checks') as { values?: unknown[] };
      return (page.values ?? []).map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return { id: `status:${String(raw.key)}`, name: String(raw.name ?? raw.key ?? 'check'), state: STATUS[String(raw.state)] ?? 'pending', url: typeof raw.url === 'string' ? raw.url : undefined };
      });
    },

    async listReviewComments(cwd, pr) {
      const detail = parse(await call(cwd, { url: `${repo}/pull-requests/${pr.number}` }, 'Could not read the pull request'), 'a pull request') as { reviewers?: Array<{ user?: { name?: unknown } }> };
      // A reviewer without a name must never make "no author" a trusted author.
      const trusted = new Set((detail.reviewers ?? []).map(reviewer => String(reviewer?.user?.name ?? '')).filter(name => name !== ''));
      const page = parse(await call(cwd, { url: `${repo}/pull-requests/${pr.number}/activities`, query: { limit: String(PR_LIMITS.comments) } }, 'Could not read the review comments'), 'review comments') as { values?: unknown[] };
      const out: ReviewComment[] = [];
      for (const activity of page.values ?? []) {
        const raw = (activity ?? {}) as { action?: unknown; comment?: { id?: unknown; text?: unknown; author?: { name?: unknown; displayName?: unknown }; state?: unknown }; commentAnchor?: { path?: unknown; line?: unknown } };
        if (raw.action !== 'COMMENTED' || typeof raw.comment?.text !== 'string' || !raw.comment.text.trim()) continue;
        out.push({
          id: String(raw.comment.id),
          author: String(raw.comment.author?.displayName ?? raw.comment.author?.name ?? 'someone'),
          fromCollaborator: typeof raw.comment.author?.name === 'string' && raw.comment.author.name !== '' && trusted.has(raw.comment.author.name),
          body: raw.comment.text.slice(0, PR_LIMITS.commentChars),
          file: typeof raw.commentAnchor?.path === 'string' ? raw.commentAnchor.path : undefined,
          line: typeof raw.commentAnchor?.line === 'number' ? raw.commentAnchor.line : undefined,
        });
      }
      return out.slice(0, PR_LIMITS.comments);
    },

    async getFailedLog() {
      return '';
    },

    async enableAutoMerge() {
      throw new GitHostError('Bitbucket Server cannot merge a pull request by itself when its checks pass. Merge it on Bitbucket.');
    },
  };
}
