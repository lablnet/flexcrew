import { GitBranch } from 'lucide-react';
import type { WorktreeState } from '../../../../shared/types/worktree.js';
import { useWorktreeToggle } from '../../hooks/useWorktreeToggle.js';
import { worktreeToggleView } from '../../lib/worktree.js';

/**
 * Composer switch that gives a new Code chat its own Git worktree. Hidden for folders without Git;
 * once on it shows the branch and cannot be turned off here (removing a worktree is a deliberate,
 * confirmed step when the chat is archived).
 */
export function WorktreeToggle({ state, chat }: { state: WorktreeState | undefined; chat?: string }) {
  const toggle = useWorktreeToggle(chat);
  const view = worktreeToggleView(state, toggle.busy);
  if (!view.visible) return null;
  return (
    <span className="relative flex items-center">
      <button type="button" role="switch" aria-checked={view.on} aria-label="Worktree" title={toggle.error ?? view.title}
        disabled={view.on || toggle.busy} onClick={() => void toggle.enable()}
        className={`flex max-w-[190px] items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-micro font-semibold transition ${view.on ? 'cursor-default text-emerald-400' : 'cursor-pointer text-subtle hover:bg-white/[0.06] hover:text-white'} disabled:opacity-100`}>
        <GitBranch className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{view.label}</span>
      </button>
      {toggle.error && (
        <span role="alert" className="absolute bottom-10 left-0 z-30 w-72 rounded-lg border border-amber-400/30 bg-surface-menu px-3 py-2 text-2xs leading-relaxed text-amber-300 shadow-xl">
          {toggle.error}
          <button type="button" onClick={toggle.clearError} className="ml-2 cursor-pointer border-0 bg-transparent p-0 text-2xs text-subtle underline hover:text-white">Dismiss</button>
        </span>
      )}
    </span>
  );
}
