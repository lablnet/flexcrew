import type { CreatePullRequestResult, PullRequestStatus } from '@flexcrew/core/services/git/pullRequestService.js';

/** What the Changes view shows about the open chat's pull request. */
export interface PullRequestView extends PullRequestStatus {
  /** Auto-fix is on for this chat's pull request. */
  autoFix: boolean;
  /** Why auto-fix turned itself off, when it did. */
  autoFixNote?: string;
}

export interface CreatePullRequestOutcome {
  result: CreatePullRequestResult;
  view: PullRequestView;
}

export interface PullRequestEvent {
  /** `fix`: a message for the chat's queue. `stopped`: auto-fix gave up and says why. */
  kind: 'fix' | 'stopped';
  sessionName: string;
  text: string;
}
