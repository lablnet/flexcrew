import { FileCode } from 'lucide-react';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { FileViewerModal } from '../modals/FileViewerModal.js';

/** The file viewer as a pane in the dock: shows the file last opened from the chat. One file at a time. */
export function FilePane({ onClose }: { onClose: () => void }) {
  const { activeFilePath, closeFile } = useFileViewer();
  if (!activeFilePath) {
    return (
      <section aria-label="File" data-docked="true" className="flex h-full flex-col items-center justify-center gap-2 bg-surface-sidebar p-6 text-center">
        <FileCode size={22} className="text-subtle" />
        <p className="m-0 text-sm text-white">No file open</p>
        <p className="m-0 max-w-xs text-xs text-subtle">Open a file from the chat and it appears here.</p>
        <button type="button" onClick={onClose} className="mt-1 cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-white transition hover:bg-white/[0.08]">Close this pane</button>
      </section>
    );
  }
  // Keyed by file: each file gets its own editor state, and the one it replaces is saved as it goes.
  return <FileViewerModal key={activeFilePath} docked filePath={activeFilePath} onClose={() => { closeFile(); onClose(); }} />;
}
