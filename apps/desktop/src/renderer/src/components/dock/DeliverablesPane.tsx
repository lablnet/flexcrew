import { FileOutput } from 'lucide-react';
import type { DeliverableFile } from '../../../../shared/types.js';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { PanelEmpty, SidebarPanel } from '../workspace/sidebar/SidebarPanel.js';

/** The finished files the agent saved in the chat's outputs folder. A file opens in the editor tab. */
export function DeliverablesPane({ files }: { files: DeliverableFile[] }) {
  const { openFile } = useFileViewer();
  return (
    <SidebarPanel id="pane-deliverables" title={`Deliverables (${files.length})`} subtitle="Finished files the agent saved for you">
      {files.length === 0 ? (
        <PanelEmpty>Nothing saved yet. Files the agent finishes for you appear here.</PanelEmpty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {files.map(file => (
            <li key={file.path}>
              <button type="button" onClick={() => openFile(file.path)} title={`Open ${file.path}`}
                className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-white/[0.03] px-2.5 py-2 text-left text-white transition hover:bg-white/[0.08]">
                <FileOutput className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{file.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidebarPanel>
  );
}
