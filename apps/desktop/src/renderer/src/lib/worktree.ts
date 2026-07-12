/** Copy for the Worktree toggle and its cleanup confirmation. */
import type { WorktreeCleanupResult, WorktreeState } from '../../../shared/types/worktree.js';

export interface WorktreeToggleView {
  /** Whether to draw the toggle at all. */
  visible: boolean;
  on: boolean;
  label: string;
  title: string;
}

export function worktreeToggleView(state: WorktreeState | undefined, busy: boolean): WorktreeToggleView {
  if (!state?.available) return { visible: false, on: false, label: '', title: '' };
  if (state.enabled) {
    return {
      visible: true, on: true, label: state.branch ?? 'Worktree',
      title: `This chat works in its own copy of the project, on branch ${state.branch ?? ''}. Other chats and your project folder are not touched.`,
    };
  }
  return {
    visible: true, on: false, label: busy ? 'Creating…' : 'Worktree',
    title: 'Work in a separate copy of this project (a Git worktree on its own branch), so this chat cannot disturb other chats or your project folder.',
  };
}

/** Title and body of the confirmation shown before a worktree that holds work is removed. */
export function worktreeLossMessage(result: Extract<WorktreeCleanupResult, { status: 'needs-confirmation' }>): { title: string; intro: string; lines: string[] } {
  return {
    title: 'Remove this chat\'s worktree?',
    intro: `The worktree on branch ${result.branch} holds work that exists nowhere else. Removing it deletes that work for good:`,
    lines: result.lines,
  };
}
