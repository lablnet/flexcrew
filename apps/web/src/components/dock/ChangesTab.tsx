import { useState } from 'react';
import { RefreshCw, Undo2 } from 'lucide-react';
import { DiffBlock, EmptyState, InlineError } from '@flexcrew/ui';
import { PullRequestBar } from './PullRequestBar.js';
import { reviewMessage } from '../../lib/reviewComments.js';
import type { GitChange } from '../../lib/gitStatus.js';
import type { useGitChanges } from '../../hooks/useGitChanges.js';

/** Changed files of the workspace with a diff for the selected one and a confirmed revert per file. */
export function ChangesTab({ git, workspaceId, onReview }: { workspaceId?: string; git: ReturnType<typeof useGitChanges>; /** Sends a review comment to the chat; true when it was accepted. */ onReview?: (message: string) => boolean }) {
  const [comment, setComment] = useState('');
  const [confirming, setConfirming] = useState<GitChange | null>(null);
  const selected = git.changes?.find((change) => change.path === git.selected) ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-white">Changes{git.changes ? ` (${git.changes.length})` : ''}</span>
        <button type="button" disabled={git.busy} onClick={() => void git.refresh()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10 disabled:opacity-40">
          <RefreshCw className={`h-3 w-3 ${git.busy ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      {workspaceId && <PullRequestBar workspaceId={workspaceId} />}
      {git.error && <InlineError message={git.error} />}
      {git.changes === null && <EmptyState compact title="Not loaded" hint="Click Refresh to read the workspace's git status." />}
      {git.notRepo && <EmptyState compact title="Not a git repository" hint="Run `git init` in the terminal to track changes." />}
      {git.changes?.length === 0 && !git.notRepo && <EmptyState compact title="No changes" hint="The working tree matches the last commit." />}
      <ul className="m-0 list-none space-y-1 p-0">
        {git.changes?.map((change) => (
          <li key={change.path} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${git.selected === change.path ? 'border-brand/50 bg-brand/10' : 'border-white/10 bg-white/[0.02]'}`}>
            <button type="button" onClick={() => void git.select(change)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-inherit">
              <span className="w-16 shrink-0 text-2xs text-subtle">{change.label}</span>
              <span className="min-w-0 truncate font-mono text-white" title={change.path}>{change.path}</span>
            </button>
            {confirming?.path === change.path ? (
              <span className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={() => { void git.revert(change); setConfirming(null); }}
                  className="cursor-pointer rounded-md border-0 bg-red-500/80 px-2 py-0.5 text-2xs text-solid">Revert</button>
                <button type="button" onClick={() => setConfirming(null)} className="cursor-pointer rounded-md border-0 bg-white/10 px-2 py-0.5 text-2xs text-white">Cancel</button>
              </span>
            ) : (
              <button type="button" aria-label={`Revert ${change.path}`} title="Revert this file" onClick={() => setConfirming(change)}
                className="shrink-0 cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-white"><Undo2 className="h-3.5 w-3.5" /></button>
            )}
          </li>
        ))}
      </ul>
      {selected && git.diff && <DiffBlock filePath={selected.path} action="Edit" diffBody={git.diff} />}
      {selected && !git.diff && <p className="m-0 text-xs text-subtle">No textual diff for this file.</p>}
      {selected && onReview && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const text = reviewMessage(selected.path, comment, git.diff); if (text && onReview(text)) setComment(''); }}>
          <input aria-label="Review comment" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={`Comment on ${selected.path} for the agent…`}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand" />
          <button type="submit" disabled={!comment.trim()} className="shrink-0 cursor-pointer rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:opacity-40">Send to chat</button>
        </form>
      )}
    </div>
  );
}
