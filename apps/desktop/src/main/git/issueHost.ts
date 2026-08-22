/**
 * Desktop side of "Start from an issue" for the open Code chat. Reading issues and the first
 * message live in core (`services/git/issues.ts`); this picks the folder and gives a fresh chat
 * its own worktree named after the issue. Nothing is sent: the renderer pre-fills the composer.
 */
import { getIssue, issueBranchSlug, issueFirstMessage, issuesAvailability, listIssues, type IssuesAvailability } from '@flexcrew/core/services/git/issues.js';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';
import type { IssueSummary } from '@flexcrew/core/services/git/pullRequests.js';

export interface IssueStart {
  /** The first message, for the composer. */
  prompt: string;
  /** Branch of the worktree that was created for the issue; null when the chat stays in the project folder. */
  branch: string | null;
}

export interface IssueHostDeps {
  git: PullRequestDeps;
  /** The open Code chat: its folder, and whether it has already been used. */
  current(): { folder: string; started: boolean; processing: boolean; git?: PullRequestDeps } | null;
  /** Give the open chat a worktree on a branch named after the issue; returns the branch, or null when that is not possible here. */
  enableWorktree(branchSlug: string): Promise<string | null>;
}

export function createIssueHost(deps: IssueHostDeps) {
  function chat() {
    const open = deps.current();
    if (!open) throw new Error('Issues are available in Code chats that have a project folder.');
    return open;
  }

  return {
    availability: async (): Promise<IssuesAvailability> => {
      const open = deps.current();
      return open ? issuesAvailability(open.folder, open.git ?? deps.git) : { available: false, reason: 'Open a Code chat with a project folder first.' };
    },

    list: async (): Promise<IssueSummary[]> => { const open = chat(); return listIssues(open.folder, open.git ?? deps.git); },

    /** Prepare the open chat for an issue. Only a chat that has not been used yet gets a worktree. */
    async start(number: unknown): Promise<IssueStart> {
      const open = chat();
      if (open.processing) throw new Error('Wait for the current task to finish first.');
      const issue = await getIssue(open.folder, number, open.git ?? deps.git);
      const branch = open.started ? null : await deps.enableWorktree(issueBranchSlug(issue)).catch(() => null);
      return { prompt: issueFirstMessage(issue), branch };
    },
  };
}
