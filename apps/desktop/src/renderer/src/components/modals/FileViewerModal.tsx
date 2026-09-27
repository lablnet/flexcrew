import { useEffect } from 'react';
import { useTheme, useCopyToClipboard } from '@flexcrew/ui';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { ExternalLink, FolderSearch, X, Copy, Check, FileCode } from 'lucide-react';
import { DockButton, PaneDescription, PaneFrame, PaneTitle } from '../dock/PaneFrame.js';
import { useFileEditor } from '../../hooks/useFileEditor.js';
import { useSystemFileActions } from '../../hooks/useSystemFileActions.js';
import type { FileChangesState } from '../../contexts/FileViewerContext.js';
import { conflictMessage, editorLanguage, fileStatus, wouldLoseChanges, type FileStatusTone } from '../../lib/fileEditor.js';

// Configure monaco to use the local bundled instance instead of requesting remote CDN
loader.config({ monaco });

interface FileViewerModalProps {
  filePath: string | null;
  onClose: () => void;
  /** Shown in the dock beside the chat instead of as a dialog. */
  docked?: boolean;
  onDock?: () => void;
  /** Accessible name of the region when several viewers share the pane (tabs). */
  label?: string;
  /** The file has (or no longer has) unsaved changes, and whether closing it now would lose them. */
  onChangesState?: (changes: FileChangesState) => void;
}

const headerButton = 'inline-flex shrink-0 whitespace-nowrap h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40 cursor-pointer';
const toneClass: Record<FileStatusTone, string> = { muted: 'text-subtle', ok: 'text-emerald-400', warn: 'text-amber-300', error: 'text-red-400' };

/**
 * File pane: opens a workspace file in Monaco and lets the user edit it. Auto-save is on by
 * default; with it off the header shows Save and Cancel. All logic lives in `useFileEditor`.
 */
export function FileViewerModal({ filePath, onClose, docked, onDock, label = 'File', onChangesState }: FileViewerModalProps) {
  const { resolvedMode } = useTheme();
  const editor = useFileEditor(filePath);
  const systemFiles = useSystemFileActions();
  const { copied, copy } = useCopyToClipboard();
  const { state } = editor;

  const { dirty } = editor;
  const atRisk = wouldLoseChanges(state, editor.autoSave);
  useEffect(() => { onChangesState?.({ dirty, atRisk }); }, [dirty, atRisk, onChangesState]);

  if (!filePath) return null;

  const ready = state.status === 'ready' ? state : null;
  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const status = fileStatus(state, editor.autoSave);
  // Pending text is saved first, so closing never drops the last keystrokes.
  const close = () => { void editor.flush().finally(onClose); };

  return (
    <PaneFrame docked={docked} label={label} onClose={close}
      dialogClassName="!max-w-5xl w-[94vw] h-[86vh] !p-0 overflow-hidden flex flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl [&>button[aria-label=Close]]:hidden [&>button:last-child]:hidden">
        <div className="pane-header flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2 border-b border-white/[0.08] bg-surface-elevated px-4">
          <div className="flex min-w-[10rem] flex-1 items-center gap-2.5">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300">
              <FileCode size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <PaneTitle docked={docked} className="m-0 flex items-center gap-2 truncate text-sm font-semibold text-white">
                <span className="truncate">{fileName}</span>
                {status.text && <span role="status" className={`shrink-0 text-[11px] font-normal ${toneClass[status.tone]}`}>{status.text}</span>}
              </PaneTitle>
              <PaneDescription docked={docked} className="m-0 mt-0.5 truncate text-[11px] text-subtle font-mono">
                {ready?.fullPath || filePath}
              </PaneDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <DockButton onDock={docked ? undefined : onDock} className={headerButton} />
            {ready && !ready.readOnlyReason && (
              <>
                <label className="mr-1 flex cursor-pointer items-center gap-1.5 text-xs text-subtle" title="Save changes automatically a moment after you stop typing">
                  <input type="checkbox" aria-label="Auto-save" checked={editor.autoSave} onChange={(event) => editor.setAutoSave(event.target.checked)} className="cursor-pointer accent-indigo-500" />
                  <span className="pane-header-label">Auto-save</span>
                </label>
                {!editor.autoSave && (
                  <>
                    <button type="button" onClick={editor.cancel} disabled={!editor.dirty || ready.saving} title="Drop unsaved changes" className={headerButton}>Cancel</button>
                    <button type="button" onClick={editor.save} disabled={!editor.canSave} title="Save changes" className={`${headerButton} !border-brand/40 !bg-brand/20 !text-white`}>Save</button>
                  </>
                )}
              </>
            )}
            <button type="button" onClick={() => ready && void copy(ready.draft)} disabled={!ready} title="Copy file contents" aria-label={copied ? 'Copied' : 'Copy file contents'} className={headerButton}>
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span className="pane-header-label">{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button type="button" onClick={() => systemFiles.openWithDefault(ready?.fullPath || filePath)} disabled={state.status === 'loading'} title="Open with system default editor" aria-label="Open in Editor" className={headerButton}>
              <ExternalLink size={13} />
              <span className="pane-header-label">Open in Editor</span>
            </button>
            <button type="button" onClick={() => systemFiles.showInFolder(ready?.fullPath || filePath)} disabled={state.status === 'loading'} aria-label="Show file in folder" title="Show this file in the file manager" className={headerButton}>
              <FolderSearch size={13} />
              <span className="pane-header-label">Show in folder</span>
            </button>
            <button type="button" onClick={close} aria-label="Close viewer" title={docked ? 'Close this pane' : 'Close viewer (Esc)'} className="grid size-8 place-items-center rounded-lg text-subtle hover:bg-white/[0.08] hover:text-white transition cursor-pointer">
              <X size={17} />
            </button>
          </div>
        </div>

        {ready?.readOnlyReason && (
          <p className="m-0 shrink-0 border-b border-white/[0.06] bg-white/[0.02] px-4 py-1.5 text-xs text-subtle">{ready.readOnlyReason}</p>
        )}
        {ready?.conflict && (
          <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-amber-500/10 px-4 py-2">
            <p className="m-0 text-xs text-amber-300">{conflictMessage(ready.conflict)}</p>
            {ready.conflict.current && (
              <div className="flex gap-1.5">
                <button type="button" onClick={editor.discard} title="Take the version on disk and drop your changes" className={headerButton}>Discard</button>
                <button type="button" onClick={editor.override} title="Save your version over the one on disk" className={headerButton}>Override</button>
              </div>
            )}
          </div>
        )}
        {ready?.saveError && <p role="alert" className="m-0 shrink-0 border-b border-white/[0.06] px-4 py-1.5 text-xs text-red-400">{ready.saveError}</p>}

        <div className="relative min-h-[160px] flex-1 bg-surface-code">
          {state.status === 'loading' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-sidebar/80 backdrop-blur-xs">
              <span className="text-xs text-subtle">Loading file…</span>
            </div>
          )}
          {state.status === 'error' && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center">
              <p className="text-sm text-red-400 font-medium mb-1">Failed to read file</p>
              <p className="text-xs text-subtle font-mono max-w-lg">{state.message}</p>
            </div>
          )}
          {ready && (
            <Editor
              height="100%"
              theme={resolvedMode === 'dark' ? 'vs-dark' : 'light'}
              language={editorLanguage(filePath)}
              path={ready.fullPath}
              value={ready.draft}
              onChange={(value) => editor.edit(value ?? '')}
              options={{
                readOnly: !!ready.readOnlyReason,
                domReadOnly: !!ready.readOnlyReason,
                fontSize: 13,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                minimap: { enabled: true, maxColumn: 80 },
                scrollBeyondLastLine: false,
                wordWrap: 'off',
                automaticLayout: true,
                lineNumbers: 'on',
                renderWhitespace: 'selection',
                scrollbar: { verticalScrollbarSize: 9, horizontalScrollbarSize: 9 },
              }}
            />
          )}
        </div>
    </PaneFrame>
  );
}
