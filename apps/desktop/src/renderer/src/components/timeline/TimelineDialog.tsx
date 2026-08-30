import { PaneWindowButton } from '../dock/PaneWindowButton.js';
import { useDiffModelPruning } from '../../hooks/useDiffModelPruning.js';
import { guardDispose } from '../../lib/safeDispose.js';
import { useTheme } from '@flexcrew/ui';
import { DiffEditor } from '@monaco-editor/react';
import { DockButton, PaneDescription, PaneFrame, PaneTitle } from '../dock/PaneFrame.js';
import { GitFork, History, Undo2, X } from 'lucide-react';
import type { TimelineController } from '../../hooks/useTimeline.js';
import { editorLanguage } from '../../lib/fileEditor.js';
import { changeLabel, forkDisabledReason, turnFilesLabel, turnTime } from '../../lib/timeline.js';

const button = 'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';

interface TimelineDialogProps {
  open: boolean;
  timeline: TimelineController;
  /** The chat is working: forking waits. */
  busy: boolean;
  onClose: () => void;
  /** Shown in the dock beside the chat instead of as a dialog. */
  docked?: boolean;
  /** Move the dialog into the dock. */
  onDock?: () => void;
  /** Move the docked pane to a window of its own, or back. */
  onPopOut?: () => void;
  onDockBack?: () => void;
}

/** Turns of a Code chat, what each changed, and "fork from here". Markup only; state is in `useTimeline`. */
export function TimelineDialog({ open, timeline, busy, onClose, docked, onDock, onPopOut, onDockBack }: TimelineDialogProps) {
  const { resolvedMode } = useTheme();
  useDiffModelPruning(open && timeline.change ? [`timeline-before/${timeline.selected}/${timeline.change.path}`, `timeline-after/${timeline.selected}/${timeline.change.path}`] : [], ['timeline-before/', 'timeline-after/']);
  if (!open) return null;
  const turns = timeline.view?.turns ?? [];
  const turn = turns.find(entry => entry.index === timeline.selected) ?? null;
  const forkOff = turn ? forkDisabledReason(turn, timeline.view?.forkProblem, busy || timeline.busy) : null;
  const change = timeline.change;
  return (
    <PaneFrame docked={docked} label="Timeline" onClose={onClose}
      dialogClassName="!max-w-[min(96vw,1400px)] w-[96vw] h-[86vh] !p-0 overflow-hidden flex flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-white/[0.08] bg-surface-elevated px-4">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><History size={17} /></div>
          <div className="min-w-0 flex-1">
            <PaneTitle docked={docked} className="m-0 text-sm font-semibold text-white">Timeline</PaneTitle>
            <PaneDescription docked={docked} className="m-0 mt-0.5 truncate text-[11px] text-subtle">
              Each turn and the files it changed with file tools. Changes made by commands are not recorded here.
            </PaneDescription>
          </div>
          <DockButton onDock={docked ? undefined : onDock} className={button} />
          {docked && <PaneWindowButton label="timeline" onPopOut={onPopOut} onDockBack={onDockBack} />}
          {turn && timeline.changes.length > 0 && (
            <button type="button" onClick={() => void timeline.copyPatch()} title="Copy this turn's changes as a patch" className={button}>
              {timeline.copied ? 'Copied' : 'Copy patch'}
            </button>
          )}
          {turn && (
            <button type="button" onClick={() => void timeline.fork(turn.index)} disabled={forkOff !== null}
              title={forkOff ?? 'Open a new chat with the conversation up to this turn, in its own worktree with the files as they were then. This chat is not changed.'} className={button}>
              <GitFork size={13} />Fork from here
            </button>
          )}
          {turn && turn.files !== null && (
            <button type="button" onClick={() => void timeline.restore(turn.index)} disabled={busy || timeline.busy || !!turn.forkProblem}
              title="Put the files that later turns changed back as they were after this turn. The conversation stays; what is replaced is saved first." className={button}>
              <Undo2 size={13} />{timeline.confirmRestore === turn.index ? 'Confirm restore' : 'Restore files to here'}
            </button>
          )}
          {docked && <button type="button" onClick={onClose} aria-label="Close timeline" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>}
        </div>
        {timeline.confirmRestore !== null && turn && timeline.confirmRestore === turn.index && (
          <p role="alert" className="m-0 shrink-0 border-b border-white/[0.08] px-4 py-1.5 text-[11px] text-amber-300">
            This replaces files that later turns changed with how they were after turn {turn.index + 1}. Anything you edited yourself in those files since is replaced too; every replaced file is saved first in .flexcrew/rewind-backups. Press Confirm restore to go on.
          </p>
        )}
        {timeline.notice && <p className="m-0 shrink-0 border-b border-white/[0.08] px-4 py-1.5 text-[11px] text-emerald-300">{timeline.notice}</p>}
        {(timeline.error || (turn && forkOff && !busy)) && (
          <p role={timeline.error ? 'alert' : undefined} className={`m-0 shrink-0 border-b border-white/[0.08] px-4 py-1.5 text-[11px] ${timeline.error ? 'text-amber-300' : 'text-subtle'}`}>{timeline.error ?? forkOff}</p>
        )}
        <div className="flex min-h-0 flex-1">
          <ol aria-label="Turns" className="m-0 w-72 shrink-0 list-none overflow-y-auto border-r border-white/[0.08] p-2">
            {timeline.loading && <li className="px-2 py-3 text-xs text-subtle">Loading…</li>}
            {!timeline.loading && turns.length === 0 && <li className="px-2 py-3 text-xs text-subtle">This chat has no turns yet.</li>}
            {turns.map(entry => (
              <li key={entry.index}>
                <button type="button" onClick={() => timeline.select(entry.index)} aria-current={entry.index === timeline.selected}
                  className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border-0 px-2.5 py-2 text-left transition ${entry.index === timeline.selected ? 'bg-white/[0.08]' : 'bg-transparent hover:bg-white/[0.04]'}`}>
                  <span className="flex items-baseline gap-2">
                    <span className="shrink-0 font-mono text-2xs text-subtle">{entry.index + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-white">{entry.title}</span>
                  </span>
                  <span className="flex gap-2 pl-5 text-2xs text-subtle">
                    <span className="min-w-0 flex-1 truncate">{turnFilesLabel(entry)}</span>
                    <span className="shrink-0">{turnTime(entry)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex min-w-0 flex-1 flex-col">
            {timeline.changes.length > 0 && (
              <ul aria-label="Files changed in this turn" className="m-0 flex shrink-0 list-none flex-wrap gap-1.5 border-b border-white/[0.08] p-2">
                {timeline.changes.map(entry => (
                  <li key={entry.path}>
                    <button type="button" onClick={() => timeline.selectPath(entry.path)} title={changeLabel(entry)}
                      className={`cursor-pointer rounded-lg border px-2 py-1 font-mono text-2xs ${change?.path === entry.path ? 'border-brand/50 bg-brand/15 text-white' : 'border-white/[0.08] bg-white/[0.02] text-subtle'}`}>
                      {entry.path} <span className="text-emerald-400">+{entry.additions}</span> <span className="text-red-400">−{entry.deletions}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="min-h-0 flex-1">
              {!change && <p className="m-0 p-6 text-sm text-subtle">{turn ? (turn.files === null ? 'This turn is from before FlexCrew recorded file changes per turn.' : 'This turn changed no files with file tools.') : 'Select a turn.'}</p>}
              {change && (
                <DiffEditor
                  // A new editor per turn and file: reusing one while its models change throws "TextModel got disposed".
                  key={`${timeline.selected}/${change.path}`}
                  // The wrapper disposes the models before the widget lets go of them, which throws; the models are small and keyed by path.
                  keepCurrentOriginalModel
                  keepCurrentModifiedModel
                  height="100%"
                  theme={resolvedMode === 'dark' ? 'vs-dark' : 'light'}
                  language={editorLanguage(change.path)}
                  original={change.before ?? ''}
                  modified={change.after ?? ''}
                  onMount={guardDispose}
                  originalModelPath={`timeline-before/${timeline.selected}/${change.path}`}
                  modifiedModelPath={`timeline-after/${timeline.selected}/${change.path}`}
                  options={{ readOnly: true, renderSideBySide: true, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true }}
                />
              )}
            </div>
          </div>
        </div>
    </PaneFrame>
  );
}
