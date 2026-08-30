import { PaneWindowButton } from '../dock/PaneWindowButton.js';
import { useDiffModelPruning } from '../../hooks/useDiffModelPruning.js';
import { guardDispose } from '../../lib/safeDispose.js';
import { useTheme } from '@flexcrew/ui';
import { DiffEditor } from '@monaco-editor/react';
import { DockButton, PaneDescription, PaneFrame, PaneTitle } from '../dock/PaneFrame.js';
import { Check, ClipboardCopy, GitCompare, MessageSquarePlus, RefreshCw, Trash2, Undo2, X } from 'lucide-react';
import type { ChangesPaneController } from '../../hooks/useChangesPane.js';
import type { PullRequestController } from '../../hooks/usePullRequest.js';
import { PullRequestBar } from './PullRequestBar.js';
import { CHANGE_STATUS_CLASS, changeStatusLabel, changesSummary, omittedReason, revertLabel } from '../../lib/changesView.js';
import { editorLanguage } from '../../lib/fileEditor.js';
import { commentLocation } from '../../lib/reviewComments.js';

const headerButton = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:cursor-default disabled:opacity-40 cursor-pointer';

interface ChangesPaneProps {
  open: boolean;
  pane: ChangesPaneController;
  /** Pull-request bar; only for Code chats. */
  pullRequest?: PullRequestController;
  /** Shown in the dock beside the chat instead of as a dialog. */
  docked?: boolean;
  /** Move the dialog into the dock. */
  onDock?: () => void;
  /** Move the docked pane to a window of its own, or back. */
  onPopOut?: () => void;
  onDockBack?: () => void;
  /** The chat is working: files cannot be reverted now. */
  busy: boolean;
  onClose: () => void;
}

/**
 * Changes pane: the files a chat changed, a side-by-side diff, and line comments that are sent
 * together as one message. Markup only; state and rules are in `useChangesPane`.
 */
export function ChangesPane({ open, pane, pullRequest, busy, onClose, docked, onDock, onPopOut, onDockBack }: ChangesPaneProps) {
  const { resolvedMode } = useTheme();
  const { changes, selected } = pane;
  // Hooks stay above the early return. Models of files no longer shown are dropped.
  useDiffModelPruning(open && selected ? [`changes-before/${selected.path}`, `changes-after/${selected.path}`] : [], ['changes-before/', 'changes-after/']);
  if (!open) return null;
  const reason = selected ? omittedReason(selected) : null;
  return (
    <PaneFrame docked={docked} label="Changes" onClose={onClose}
      dialogClassName="!max-w-[min(96vw,1500px)] w-[96vw] h-[90vh] !p-0 overflow-hidden flex flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl [&>button[aria-label=Close]]:hidden [&>button:last-child]:hidden">
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-surface-elevated px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><GitCompare size={18} /></div>
            <div className="min-w-0">
              <PaneTitle docked={docked} className="m-0 text-sm font-semibold text-white">Changes</PaneTitle>
              <PaneDescription docked={docked} className="m-0 mt-0.5 truncate text-[11px] text-subtle">
                {pane.loading ? 'Loading…' : changes ? changesSummary(changes) : 'What this chat changed'}
              </PaneDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <DockButton onDock={docked ? undefined : onDock} className={headerButton} />
            {docked && <PaneWindowButton label="changes" onPopOut={onPopOut} onDockBack={onDockBack} />}
            <button type="button" onClick={() => void pane.refresh()} disabled={pane.loading} title="Load the changes again" className={headerButton}><RefreshCw size={13} />Refresh</button>
            <button type="button" onClick={() => void pane.copyPatch()} disabled={!changes?.files.length} title="Copy every change as one patch" className={headerButton}>
              {pane.copied ? <Check size={13} /> : <ClipboardCopy size={13} />}{pane.copied ? 'Copied' : 'Copy patch'}
            </button>
            <button type="button" onClick={pane.sendAll} disabled={pane.comments.length === 0} title="Send all comments to the chat as one message"
              className={`${headerButton} ${pane.comments.length ? '!border-brand/40 !bg-brand/20 !text-white' : ''}`}>
              <MessageSquarePlus size={13} />{pane.comments.length ? `Send ${pane.comments.length} comment${pane.comments.length === 1 ? '' : 's'}` : 'Send comments'}
            </button>
            <button type="button" onClick={onClose} aria-label="Close changes" title={docked ? 'Close this pane' : 'Close (Esc)'} className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
          </div>
        </div>
        {pullRequest && <PullRequestBar pr={pullRequest} />}

        {pane.error && <p role="alert" className="m-0 shrink-0 border-b border-white/[0.06] bg-amber-500/10 px-4 py-1.5 text-xs text-amber-300">{pane.error}</p>}

        <div className="flex min-h-0 flex-1">
          <nav aria-label="Changed files" className="w-64 shrink-0 overflow-y-auto border-r border-white/[0.08] p-2">
            {changes?.files.length === 0 && <p className="m-0 px-2 py-3 text-xs text-subtle">No files have changed.</p>}
            {changes?.files.map(file => (
              <button key={file.path} type="button" onClick={() => pane.select(file.path)} aria-current={file.path === selected?.path ? 'true' : undefined} title={file.path}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 px-2 py-1.5 text-left text-xs transition ${file.path === selected?.path ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05]'}`}>
                <span className={`w-12 shrink-0 text-2xs ${CHANGE_STATUS_CLASS[file.status]}`}>{changeStatusLabel(file.status)}</span>
                <span className="min-w-0 flex-1 truncate font-mono" dir="rtl">{file.path}</span>
                {!!pane.counts[file.path] && <span className="shrink-0 rounded-full bg-brand/30 px-1.5 text-2xs text-white" title="Comments on this file">{pane.counts[file.path]}</span>}
                <span className="shrink-0 font-mono text-2xs text-subtle">+{file.additions} −{file.deletions}</span>
              </button>
            ))}
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            {selected && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-1.5">
                <span className="min-w-0 truncate font-mono text-xs text-white" title={selected.path}>{selected.path}</span>
                <button type="button" onClick={() => void pane.revert(selected)} disabled={busy || !!reason || pane.busyPath === selected.path}
                  title={busy ? 'Wait for the current task to finish' : revertLabel(selected)} className={headerButton}>
                  <Undo2 size={13} />{pane.busyPath === selected.path ? 'Working…' : revertLabel(selected)}
                </button>
              </div>
            )}
            <div className="relative min-h-0 flex-1 bg-surface-code">
              {!selected && <p className="m-0 p-6 text-sm text-subtle">{pane.loading ? 'Loading…' : 'Select a file to see what changed.'}</p>}
              {selected && reason && <p className="m-0 p-6 text-sm text-subtle">{reason}</p>}
              {selected && !reason && (
                <DiffEditor
                  key={selected.path}
                  // The wrapper disposes the models before the widget lets go of them, which throws; the models are small and keyed by path.
                  keepCurrentOriginalModel
                  keepCurrentModifiedModel
                  height="100%"
                  theme={resolvedMode === 'dark' ? 'vs-dark' : 'light'}
                  language={editorLanguage(selected.path)}
                  original={selected.before ?? ''}
                  modified={selected.after ?? ''}
                  originalModelPath={`changes-before/${selected.path}`}
                  modifiedModelPath={`changes-after/${selected.path}`}
                  onMount={editor => {
                    guardDispose(editor);
                    // The comment is about the lines selected in the changed (right-hand) file.
                    const modified = editor.getModifiedEditor();
                    const report = () => {
                      const range = modified.getSelection();
                      if (range) pane.setSelection({ startLine: range.startLineNumber, endLine: range.endLineNumber });
                    };
                    modified.onDidChangeCursorSelection(report);
                    // A click on the line the cursor is already on changes no selection, so
                    // clicking and focusing report the line too.
                    modified.onMouseUp(report);
                    modified.onDidFocusEditorText(report);
                  }}
                  options={{ readOnly: true, originalEditable: false, renderSideBySide: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true }}
                />
              )}
            </div>

            {selected && !reason && selected.after !== null && (
              <form onSubmit={event => { event.preventDefault(); pane.addCurrent(); }} className="flex shrink-0 items-start gap-2 border-t border-white/[0.08] px-4 py-2">
                <label className="min-w-0 flex-1">
                  <span className="mb-1 block text-2xs text-subtle">
                    {pane.selection ? `Comment on ${commentLocation({ file: selected.path, ...pane.selection })}` : 'Click a line in the right-hand file (or select several) to comment on it'}
                  </span>
                  <textarea value={pane.note} onChange={event => pane.setNote(event.target.value)} rows={2} disabled={!pane.selection} aria-label="Comment"
                    placeholder="What should change here?" className="w-full resize-none rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-subtle disabled:opacity-50" />
                  {pane.problem && <span className="mt-1 block text-2xs text-amber-300">{pane.problem}</span>}
                </label>
                <button type="submit" disabled={!pane.canAdd} className={`${headerButton} mt-5`}>Add comment</button>
              </form>
            )}
          </div>

          {pane.comments.length > 0 && (
            <aside aria-label="Comments" className="w-72 shrink-0 overflow-y-auto border-l border-white/[0.08] p-3">
              <h4 className="m-0 mb-2 text-xs font-medium text-subtle">Comments to send ({pane.comments.length})</h4>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {pane.comments.map(comment => (
                  <li key={comment.id} className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-2">
                    <div className="flex items-center justify-between gap-2">
                      <button type="button" onClick={() => pane.select(comment.file)} className="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left font-mono text-2xs text-indigo-300 hover:underline" title={commentLocation(comment)}>{commentLocation(comment)}</button>
                      <button type="button" onClick={() => pane.remove(comment.id)} aria-label={`Remove comment on ${commentLocation(comment)}`} title="Remove comment" className="grid size-5 shrink-0 cursor-pointer place-items-center rounded border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white"><Trash2 size={12} /></button>
                    </div>
                    <p className="m-0 mt-1 whitespace-pre-wrap break-words text-xs text-white">{comment.note}</p>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
    </PaneFrame>
  );
}
