import { FileCode, X } from 'lucide-react';
import { FileViewerModal } from '../modals/FileViewerModal.js';
import { useFileTabs } from '../../hooks/useFileTabs.js';
import { PaneWindowButton } from './PaneWindowButton.js';

/**
 * The file viewer as a pane in the dock: every file opened from the chat is a tab. All tabs stay
 * mounted (the ones behind are only hidden), so each keeps its own text and unsaved changes.
 */
export function FilePane({ onClose, onPopOut, onDockBack }: { onClose: () => void; onPopOut?: () => void; onDockBack?: () => void }) {
  const tabs = useFileTabs();
  if (tabs.paths.length === 0) {
    return (
      <section aria-label="File" data-docked="true" className="flex h-full flex-col items-center justify-center gap-2 bg-surface-sidebar p-6 text-center">
        <FileCode size={22} className="text-subtle" />
        <p className="m-0 text-sm text-white">No file open</p>
        <p className="m-0 max-w-xs text-xs text-subtle">Open a file from the chat and it appears here.</p>
        <button type="button" onClick={onClose} className="mt-1 cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-white transition hover:bg-white/[0.08]">Close this pane</button>
      </section>
    );
  }
  // Closing the last tab closes the pane, as closing the one file always did.
  const closeTab = (path: string) => { tabs.close(path); if (tabs.paths.length === 1) onClose(); };
  return (
    <section aria-label="File" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <div role="tablist" aria-label="Open files" className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-surface-elevated px-2 py-1.5">
        {tabs.paths.map(path => (
          <div key={path} className={`flex shrink-0 items-center rounded-md ${path === tabs.active ? 'bg-white/[0.1] text-white' : 'text-subtle hover:bg-white/[0.05]'}`}>
            <button type="button" role="tab" aria-selected={path === tabs.active} title={path} onClick={() => tabs.activate(path)}
              className="flex max-w-[180px] cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2 py-1 text-xs text-inherit">
              <span className="truncate">{tabs.labels[path]}</span>
              {tabs.dirty.includes(path) && <span role="img" aria-label="Unsaved changes" className="size-1.5 shrink-0 rounded-full bg-amber-300" />}
            </button>
            <button type="button" aria-label={`Close ${tabs.labels[path]}`} title="Close this file" onClick={() => closeTab(path)}
              className="mr-1 grid size-4 cursor-pointer place-items-center rounded border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white"><X size={11} /></button>
          </div>
        ))}
        <span className="flex-1" />
        <PaneWindowButton label="file" onPopOut={onPopOut} onDockBack={onDockBack} />
      </div>
      <div className="relative min-h-0 flex-1">
        {tabs.paths.map(path => (
          <div key={path} hidden={path !== tabs.active} className="h-full">
            <FileViewerModal docked filePath={path} label={`File ${tabs.labels[path]}`} onClose={() => closeTab(path)}
              onDirtyChange={dirty => tabs.markDirty(path, dirty)} />
          </div>
        ))}
      </div>
    </section>
  );
}
