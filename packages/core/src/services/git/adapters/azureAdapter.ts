import { isSafeBranchName, type GitRemote } from '../gitHost.js';
import { GitHostError, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';

const INSTALL = 'The Azure CLI (az) is not installed. Install it from https://learn.microsoft.com/cli/azure/install-azure-cli, add its DevOps extension ("az extension add --name azure-devops") and run "az login".';

function json(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GitHostError(`Azure DevOps returned ${what} FlexCrew could not read.`);
  }
}

const branchName = (ref: unknown) => String(ref ?? '').replace(/^refs\/heads\//, '');

function pullRequest(value: unknown): PullRequest {
  const raw = (value ?? {}) as Record<string, unknown>;
  const repository = (raw.repository ?? {}) as Record<string, unknown>;
  if (typeof raw.pullRequestId !== 'number' || typeof repository.webUrl !== 'string') throw new GitHostError('Azure DevOps returned a pull request FlexCrew could not read.');
  const status = String(raw.status);
  return {
    number: raw.pullRequestId,
    url: `${repository.webUrl}/pullrequest/${raw.pullRequestId}`,
    title: String(raw.title ?? ''),
    state: status === 'completed' ? 'merged' : status === 'abandoned' ? 'closed' : 'open',
    draft: raw.isDraft === true,
    head: branchName(raw.sourceRefName),
    base: branchName(raw.targetRefName),
    autoMerge: !!raw.autoCompleteSetBy,
  };
}

const POLICY: Record<string, CheckState> = { approved: 'passing', rejected: 'failing', broken: 'failing', queued: 'pending', running: 'pending', notApplicable: 'skipped' };

/**
 * Azure DevOps Repos through the `az` command-line tool and its `azure-devops` extension, which
 * keep the user's sign-in. The organisation, project and repository come from the remote, so
 * nothing depends on `az devops configure`.
 */
export function createAzureAdapter(run: CliRunner, remote: Pick<GitRemote, 'owner' | 'repo'>): GitHostPort {
  const [org = '', project = ''] = remote.owner.split('/');
  const scope = ['--organization', `https://dev.azure.com/${org}`, '--project', project, '--output', 'json'];
  const az = async (cwd: string, args: readonly string[], what: string) => {
    const result = await run('az', [...args, ...scope], { cwd });
    if (result.missing) throw new GitHostError(INSTALL);
    if (result.code !== 0) throw new GitHostError(`${what}: ${result.stderr.trim().split('\n').slice(-3).join(' ').slice(0, 400) || 'az failed.'}`);
    return result.stdout;
  };

  return {
    kind: 'azure-devops',
    capabilities: { checks: true, failedLog: true, reviewComments: true, autoMerge: true },

    async availability(cwd) {
      const result = await run('az', ['account', 'show', '--output', 'none'], { cwd });
      if (result.missing) return { ok: false, reason: INSTALL };
      return result.code === 0 ? { ok: true } : { ok: false, reason: 'The Azure CLI is not signed in. Run "az login" in a terminal.' };
    },

    async findPullRequest(cwd, branch) {
      if (!isSafeBranchName(branch)) throw new GitHostError('That branch name cannot be used.');
      const list = json(await az(cwd, ['repos', 'pr', 'list', '--repository', remote.repo, '--source-branch', branch, '--status', 'all', '--top', '1'], 'Could not look up the pull request'), 'pull requests');
      return Array.isArray(list) && list.length ? pullRequest(list[0]) : null;
    },

    async createPullRequest(cwd, draft) {
      if (!isSafeBranchName(draft.head) || !isSafeBranchName(draft.base)) throw new GitHostError('That branch name cannot be used.');
      const created = await az(cwd, [
        'repos', 'pr', 'create', '--repository', remote.repo, '--source-branch', draft.head, '--target-branch', draft.base,
        '--title', draft.title, '--description', draft.body, '--draft', draft.draft ? 'true' : 'false',
      ], 'The pull request was not created');
      return pullRequest(json(created, 'a pull request'));
    },

    async getChecks(cwd, pr) {
      const policies = json(await az(cwd, ['repos', 'pr', 'policy', 'list', '--id', String(pr.number)], 'Could not read the policies'), 'policies');
      return (Array.isArray(policies) ? policies : []).slice(0, PR_LIMITS.checks).map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        const configuration = (raw.configuration ?? {}) as { type?: { displayName?: unknown }; settings?: { displayName?: unknown } };
        const name = String(configuration.settings?.displayName ?? configuration.type?.displayName ?? 'policy');
        // A build policy says which build it ran; its address is how the failed log is found later.
        const buildId = (raw.context as { buildId?: unknown } | undefined)?.buildId;
        return { id: `policy:${String(raw.evaluationId)}`, name, state: POLICY[String(raw.status)] ?? 'pending', ...(typeof buildId === 'number' ? { url: `https://dev.azure.com/${org}/${project}/_build/results?buildId=${buildId}` } : {}) };
      });
    },

    async listReviewComments(cwd, pr) {
      // The pull request names who may be asked: its author and its reviewers. Anyone else is shown, not obeyed.
      const detail = (json(await az(cwd, ['repos', 'pr', 'show', '--id', String(pr.number)], 'Could not read the pull request'), 'a pull request') ?? {}) as {
        createdBy?: { uniqueName?: unknown }; reviewers?: Array<{ uniqueName?: unknown }>;
      };
      const trusted = new Set([detail.createdBy?.uniqueName, ...(detail.reviewers ?? []).map(reviewer => reviewer?.uniqueName)].filter((name): name is string => typeof name === 'string'));
      // `az devops invoke` has no --project; the project goes in the route.
      const result = await run('az', [
        'devops', 'invoke', '--area', 'git', '--resource', 'pullRequestThreads', '--api-version', '7.1',
        '--route-parameters', `project=${project}`, `repositoryId=${remote.repo}`, `pullRequestId=${pr.number}`,
        '--organization', `https://dev.azure.com/${org}`, '--output', 'json',
      ], { cwd });
      if (result.missing) throw new GitHostError(INSTALL);
      if (result.code !== 0) throw new GitHostError(`Could not read the review comments: ${result.stderr.trim().split('\n').slice(-3).join(' ').slice(0, 400) || 'az failed.'}`);
      const threads = ((json(result.stdout, 'review comments') ?? {}) as { value?: unknown[] }).value ?? [];
      const out: ReviewComment[] = [];
      for (const thread of threads) {
        const raw = (thread ?? {}) as { id?: unknown; isDeleted?: unknown; comments?: unknown[]; threadContext?: { filePath?: unknown; rightFileStart?: { line?: unknown } } | null };
        if (raw.isDeleted === true) continue;
        for (const entry of raw.comments ?? []) {
          const comment = (entry ?? {}) as { id?: unknown; content?: unknown; commentType?: unknown; isDeleted?: unknown; author?: { uniqueName?: unknown; displayName?: unknown } };
          // System comments ("X voted", "policy updated") are not review.
          if (comment.commentType === 'system' || comment.isDeleted === true || typeof comment.content !== 'string' || !comment.content.trim()) continue;
          const unique = typeof comment.author?.uniqueName === 'string' ? comment.author.uniqueName : '';
          const path = raw.threadContext?.filePath;
          const line = raw.threadContext?.rightFileStart?.line;
          out.push({
            id: `${String(raw.id)}:${String(comment.id)}`,
            author: String(comment.author?.displayName ?? (unique || 'someone')),
            fromCollaborator: unique !== '' && trusted.has(unique),
            body: comment.content.slice(0, PR_LIMITS.commentChars),
            file: typeof path === 'string' ? path.replace(/^\//, '') : undefined,
            line: typeof line === 'number' && line > 0 ? line : undefined,
          });
        }
      }
      return out.slice(-PR_LIMITS.comments);
    },

    /** The last log of the build a failed policy ran (where a failing step ends up); nothing when the policy has no build. */
    async getFailedLog(cwd, check) {
      const buildId = /[?&]buildId=(\d+)/.exec(check.url ?? '')?.[1];
      if (!buildId) return '';
      const invoke = async (extra: string[]): Promise<string> => {
        const result = await run('az', [
          'devops', 'invoke', '--area', 'build', '--api-version', '7.1', '--organization', `https://dev.azure.com/${org}`, '--output', 'json', ...extra,
        ], { cwd });
        if (result.code !== 0) throw new GitHostError('The build log could not be read.');
        return result.stdout;
      };
      try {
        const list = json(await invoke(['--resource', 'logs', '--route-parameters', `project=${project}`, `buildId=${buildId}`]), 'build logs') as { value?: Array<{ id?: unknown }> };
        const last = (list.value ?? []).map(entry => entry?.id).filter((id): id is number => typeof id === 'number').sort((a, b) => b - a)[0];
        if (last === undefined) return '';
        const lines = json(await invoke(['--resource', 'logs', '--route-parameters', `project=${project}`, `buildId=${buildId}`, `logId=${last}`]), 'a build log') as { value?: unknown[] };
        return (Array.isArray(lines.value) ? lines.value.map(String).join('\n') : '').slice(-PR_LIMITS.logChars);
      } catch {
        return '';
      }
    },

    async enableAutoMerge(cwd, pr) {
      await az(cwd, ['repos', 'pr', 'update', '--id', String(pr.number), '--auto-complete', 'true'], 'Merge when ready could not be turned on');
    },
  };
}
