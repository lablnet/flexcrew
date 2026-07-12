import type { WorktreeWork } from '@flexcrew/core/services/worktree/sessionWorktrees.js';

/** What the Worktree toggle of the open chat shows. */
export interface WorktreeState {
  /** The toggle is offered (a Code chat whose folder is a Git repository with a commit). */
  available: boolean;
  /** The chat works in its own worktree. */
  enabled: boolean;
  branch: string | null;
  path: string | null;
}

export type WorktreeCleanupResult =
  /** The chat has no worktree. */
  | { status: 'none' }
  | { status: 'removed'; branch: string }
  /** Nothing was removed. Show `lines` and call again with `work` once the user agrees. */
  | { status: 'needs-confirmation'; branch: string; work: WorktreeWork; lines: string[] };
