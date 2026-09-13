import { ConfirmDialog } from '@flexcrew/ui';
import type { WorktreeCleanupResult } from '../../../../shared/types/worktree.js';
import { worktreeLossMessage } from '../../lib/worktree.js';

interface WorktreeLossDialogProps {
  pending: Extract<WorktreeCleanupResult, { status: 'needs-confirmation' }> | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onKeep: () => void;
}

/** Asked before a worktree that holds uncommitted or unpushed work is removed; lists that work. */
export function WorktreeLossDialog({ pending, busy, error, onConfirm, onKeep }: WorktreeLossDialogProps) {
  if (!pending) return null;
  const message = worktreeLossMessage(pending);
  return (
    <ConfirmDialog open destructive title={message.title} confirmLabel="Remove worktree and its work" busy={busy} error={error} onConfirm={onConfirm} onCancel={onKeep}
      description={
        <>
          <span className="block">{message.intro}</span>
          <span className="mt-2 block max-h-48 overflow-y-auto whitespace-pre rounded-lg bg-surface-code px-3 py-2 font-mono text-2xs text-subtle-light">{message.lines.join('\n')}</span>
          <span className="mt-2 block">Choose Cancel to keep the worktree. The chat stays archived either way.</span>
        </>
      }
    />
  );
}
