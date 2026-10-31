import { useState } from 'react';
import { FileCode, FilePlus, Save, Terminal as TerminalIcon, X } from 'lucide-react';
import { EmptyState, InlineError, SegmentedControl, Skeleton } from '@flexcrew/ui';
import { useNewFileForm } from '../../hooks/useNewFileForm.js';
import { useWorkspaceFiles } from '../../hooks/useWorkspaceFiles.js';
import { FileTree } from '../workspaces/FileTree.js';
import { Terminal } from '../workspaces/Terminal.js';

type DockTab = 'files' | 'terminal';

const TABS: ReadonlyArray<readonly [DockTab, string]> = [
  ['files', 'Files'],
  ['terminal', 'Terminal'],
];

/** Desktop-parity right-side Code dock: live workspace files, inline editor, and sandbox terminal. */
export function CodeWorkspaceDock({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const [tab, setTab] = useState<DockTab>('files');
  const files = useWorkspaceFiles(workspaceId);
  const newFile = useNewFileForm(files.create);

  return (
    <aside aria-label="Workspace dock" className="hidden h-full w-[420px] shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar lg:flex xl:w-[500px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-2">
          {tab === 'files' ? <FileCode className="h-4 w-4 text-brand-lighter" /> : <TerminalIcon className="h-4 w-4 text-brand-lighter" />}
          <SegmentedControl label="Dock tab" value={tab} options={TABS} onChange={setTab} />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close workspace dock"
          className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {files.error && <div className="px-3 pt-2"><InlineError message={files.error} /></div>}

      {tab === 'files' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-52 shrink-0 flex-col border-b border-white/[0.06]">
            <form onSubmit={newFile.submit} className="flex items-center gap-1 p-2">
              <input
                aria-label="New file path"
                value={newFile.path}
                onChange={(e) => newFile.setPath(e.target.value)}
                placeholder="new/file.ts"
                className="min-w-0 flex-1 rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand"
              />
              <button type="submit" aria-label="Create file" disabled={!newFile.canCreate}
                className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:text-white disabled:opacity-40">
                <FilePlus className="h-4 w-4" />
              </button>
            </form>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {files.loading && !files.listing ? (
                <Skeleton />
              ) : (
                <FileTree
                  nodes={files.tree}
                  selected={files.selected}
                  onSelect={(path) => void files.select(path)}
                  onDelete={(path) => void files.remove(path)}
                />
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col bg-surface-canvas">
            {files.selected === null ? (
              <div className="flex min-h-0 flex-1 items-center justify-center p-4">
                <EmptyState compact title="Select a file" hint="Click any file above to inspect or edit it." />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5">
                  <span className="min-w-0 truncate font-mono text-xs text-subtle-light" title={files.selected}>
                    {files.selected}{files.dirty ? ' •' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void files.save()}
                    disabled={!files.dirty || files.saving}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" /> {files.saving ? 'Saving…' : 'Save'}
                  </button>
                </div>
                <textarea
                  aria-label="File contents"
                  spellCheck={false}
                  value={files.content}
                  onChange={(e) => files.edit(e.target.value)}
                  className="min-h-0 flex-1 resize-none border-0 bg-transparent p-3 font-mono text-xs leading-relaxed text-white outline-none"
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <Terminal files={files} />
        </div>
      )}
    </aside>
  );
}
