import { isSafeBranchName } from '../gitHost.js';
import { GitHostError, ISSUE_LIMITS, PR_LIMITS, type CheckRun, type CheckState, type CliRunner, type GitHostPort, type PullRequest, type ReviewComment } from '../pullRequests.js';

function json(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GitHostError(`GitLab returned ${what} FlexCrew could not read.`);
  }
}

function mergeRequest(value: unknown): PullRequest {
  const raw = (value ?? {}) as Record<string, unknown>;
  if (typeof raw.iid !== 'number' || typeof raw.web_url !== 'string') throw new GitHostError('GitLab returned a merge request FlexCrew could not read.');
  const state = String(raw.state);
  return {
    number: raw.iid,
    url: raw.web_url,
    title: String(raw.title ?? ''),
    state: state === 'merged' ? 'merged' : state === 'closed' ? 'closed' : 'open',
    draft: raw.draft === true || raw.work_in_progress === true,
    head: String(raw.source_branch ?? ''),
    base: String(raw.target_branch ?? ''),
    autoMerge: raw.merge_when_pipeline_succeeds === true,
  };
}

const JOB_STATES: Record<string, CheckState> = {
  success: 'passing', failed: 'failing', canceled: 'failing', skipped: 'skipped', manual: 'skipped',
  created: 'pending', pending: 'pending', running: 'pending', waiting_for_resource: 'pending', preparing: 'pending', scheduled: 'pending',
};

/**
 * GitLab (gitlab.com and self-hosted) through the `glab` command-line tool. Every call uses
 * `glab api` with the project placeholder `:id`, so it does not depend on how glab prints things.
 * A merge request note does not say whether its author can push, so its author is looked up in the
 * project's members: Developer access or more counts as a collaborator; anyone else is only shown.
 */
export function createGlabAdapter(run: CliRunner): GitHostPort {
  const api = async (cwd: string, args: readonly string[], what: string) => {
    const result = await run('glab', ['api', ...args], { cwd });
    if (result.missing) throw new GitHostError('The GitLab CLI (glab) is not installed. Install it from https://gitlab.com/gitlab-org/cli, then run "glab auth login".');
    if (result.code !== 0) throw new GitHostError(`${what}: ${result.stderr.trim().split('\n').slice(-3).join(' ').slice(0, 400) || 'glab failed.'}`);
    return result.stdout;
  };

  return {
    kind: 'gitlab',
    capabilities: { issues: true, checks: true, failedLog: true, reviewComments: true, autoMerge: true },

    async availability(cwd) {
      const result = await run('glab', ['auth', 'status'], { cwd });
      if (result.missing) return { ok: false, reason: 'The GitLab CLI (glab) is not installed. Install it from https://gitlab.com/gitlab-org/cli, then run "glab auth login".' };
      return result.code === 0 ? { ok: true } : { ok: false, reason: 'The GitLab CLI is not signed in. Run "glab auth login" in a terminal.' };
    },

    async findPullRequest(cwd, branch) {
      if (!isSafeBranchName(branch)) throw new GitHostError('That branch name cannot be used.');
      const list = json(await api(cwd, [`projects/:id/merge_requests?source_branch=${encodeURIComponent(branch)}&order_by=updated_at&per_page=1`], 'Could not look up the merge request'), 'merge requests');
      return Array.isArray(list) && list.length ? mergeRequest(list[0]) : null;
    },

    async createPullRequest(cwd, draft) {
      if (!isSafeBranchName(draft.head) || !isSafeBranchName(draft.base)) throw new GitHostError('That branch name cannot be used.');
      // `-f` sends the value as a literal string field; it is never read as a file or a flag.
      const created = await api(cwd, [
        '-X', 'POST', 'projects/:id/merge_requests',
        '-f', `source_branch=${draft.head}`, '-f', `target_branch=${draft.base}`,
        '-f', `title=${draft.draft ? 'Draft: ' : ''}${draft.title}`, '-f', `description=${draft.body}`,
      ], 'The merge request was not created');
      return mergeRequest(json(created, 'a merge request'));
    },

    async getChecks(cwd, pr) {
      const pipelines = json(await api(cwd, [`projects/:id/merge_requests/${pr.number}/pipelines?per_page=1`], 'Could not read the pipelines'), 'pipelines');
      const pipeline = Array.isArray(pipelines) ? (pipelines[0] as { id?: unknown } | undefined) : undefined;
      if (typeof pipeline?.id !== 'number') return [];
      const jobs = json(await api(cwd, [`projects/:id/pipelines/${pipeline.id}/jobs?per_page=${PR_LIMITS.checks}`], 'Could not read the pipeline jobs'), 'jobs');
      if (!Array.isArray(jobs)) return [];
      return jobs.map((entry): CheckRun => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        // A failed job that is allowed to fail does not block the merge request.
        const state = raw.status === 'failed' && raw.allow_failure === true ? 'skipped' : JOB_STATES[String(raw.status)] ?? 'pending';
        return { id: `job:${String(raw.id)}`, name: [raw.stage, raw.name].filter(part => typeof part === 'string' && part).join(' / ') || 'job', state, url: typeof raw.web_url === 'string' ? raw.web_url : undefined };
      });
    },

    async listReviewComments(cwd, pr) {
      const discussions = json(await api(cwd, [`projects/:id/merge_requests/${pr.number}/discussions?per_page=${PR_LIMITS.comments}`], 'Could not read the review comments'), 'review comments');
      const members = new Map<number, boolean>();
      // Developer (30) and above can push; 404 or any failure means "not a member".
      const canPush = async (userId: number): Promise<boolean> => {
        const known = members.get(userId);
        if (known !== undefined) return known;
        let result = false;
        try {
          const member = json(await api(cwd, [`projects/:id/members/all/${userId}`], 'Could not read the member'), 'a member') as { access_level?: unknown };
          result = typeof member?.access_level === 'number' && member.access_level >= 30;
        } catch { /* not a member, or the host would not say */ }
        members.set(userId, result);
        return result;
      };
      const out: ReviewComment[] = [];
      for (const discussion of Array.isArray(discussions) ? discussions : []) {
        for (const note of ((discussion as { notes?: unknown[] })?.notes ?? [])) {
          const raw = (note ?? {}) as { id?: unknown; body?: unknown; system?: unknown; resolved?: unknown; author?: { id?: unknown; username?: unknown }; position?: { new_path?: unknown; new_line?: unknown } };
          // System notes ("changed the description") are not review; resolved threads are done.
          if (raw.system === true || raw.resolved === true || typeof raw.body !== 'string' || !raw.body.trim()) continue;
          out.push({
            id: String(raw.id),
            author: String(raw.author?.username ?? 'someone'),
            fromCollaborator: typeof raw.author?.id === 'number' ? await canPush(raw.author.id) : false,
            body: raw.body.slice(0, PR_LIMITS.commentChars),
            file: typeof raw.position?.new_path === 'string' ? raw.position.new_path : undefined,
            line: typeof raw.position?.new_line === 'number' ? raw.position.new_line : undefined,
          });
        }
      }
      return out.slice(-PR_LIMITS.comments);
    },

    async getFailedLog(cwd, check) {
      const id = /^job:(\d+)$/.exec(check.id)?.[1];
      if (!id) return '';
      try {
        return (await api(cwd, [`projects/:id/jobs/${id}/trace`], 'Could not read the job log')).slice(-PR_LIMITS.logChars);
      } catch {
        return '';
      }
    },

    async listIssues(cwd, options) {
      const list = json(await api(cwd, [`projects/:id/issues?state=opened&order_by=updated_at&per_page=${ISSUE_LIMITS.list}${options?.label ? `&labels=${encodeURIComponent(options.label)}` : ''}`], 'Could not read the issues'), 'issues');
      return (Array.isArray(list) ? list : []).flatMap(entry => {
        const raw = (entry ?? {}) as Record<string, unknown>;
        return typeof raw.iid === 'number' && typeof raw.web_url === 'string' ? [{ number: raw.iid, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.web_url }] : [];
      });
    },

    async getIssue(cwd, number) {
      if (!Number.isInteger(number) || number < 1) throw new GitHostError('That is not an issue number.');
      const raw = (json(await api(cwd, [`projects/:id/issues/${number}`], 'Could not read the issue'), 'an issue') ?? {}) as Record<string, unknown>;
      if (typeof raw.iid !== 'number' || typeof raw.web_url !== 'string') throw new GitHostError('GitLab returned an issue FlexCrew could not read.');
      return { number: raw.iid, title: String(raw.title ?? '').slice(0, ISSUE_LIMITS.titleChars), url: raw.web_url, body: String(raw.description ?? '').slice(0, ISSUE_LIMITS.bodyChars) };
    },

    async enableAutoMerge(cwd, pr) {
      await api(cwd, ['-X', 'PUT', `projects/:id/merge_requests/${pr.number}/merge`, '-f', 'merge_when_pipeline_succeeds=true'], 'Merge when ready could not be turned on');
    },
  };
}
