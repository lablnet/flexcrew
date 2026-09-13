import { CircleDot, Split } from 'lucide-react';
import type { WorktreeState } from '../../../../shared/types/worktree.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';

const button = 'flex items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-micro font-semibold text-subtle transition cursor-pointer hover:bg-white/[0.06] hover:text-white';

/**
 * Ways to begin a new Code chat besides typing: from an issue, or the same task on several
 * models. Offered where the Worktree toggle is (a Git folder) and only before the chat has its
 * own worktree; both open the same dialogs as the command palette.
 */
export function StartFromButtons({ state }: { state: WorktreeState | undefined }) {
  if (!state?.available || state.enabled) return null;
  return (
    <>
      <button type="button" aria-label="Start from an issue" title="Start from an issue of this repository" onClick={() => dispatchAppCommand({ type: 'open-issues' })} className={button}>
        <CircleDot className="h-3.5 w-3.5 shrink-0" /><span>Issue</span>
      </button>
      <button type="button" aria-label="Race models" title="Run the same task on several models, each in its own worktree" onClick={() => dispatchAppCommand({ type: 'open-race' })} className={button}>
        <Split className="h-3.5 w-3.5 shrink-0" /><span>Race</span>
      </button>
    </>
  );
}
