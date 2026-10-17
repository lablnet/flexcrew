import { Folder } from 'lucide-react';
import type { ContextFile } from '../../../../shared/types/workspace.js';
import { ContextFileList } from '../workspace/sidebar/ContextFileList.js';
import { SidebarPanel } from '../workspace/sidebar/SidebarPanel.js';

/** The files the agent read or edited in this chat. A file opens in the editor tab. */
export function ContextPane({ files, projectName }: { files: ContextFile[]; projectName?: string }) {
  return (
    <SidebarPanel id="pane-context" title="Context" subtitle="Files the agent read or edited in this chat">
      <ContextFileList
        files={files}
        emptyMessage="Files the agent reads or edits in this chat appear here."
        header={projectName ? (
          <div className="mb-2 flex items-center gap-2.5 rounded-lg bg-white/[0.03] p-2.5 text-white">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-brand/15 text-brand-lighter"><Folder className="h-3.5 w-3.5" /></div>
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-xs font-medium">{projectName}</p>
              <p className="m-0 mt-0.5 text-2xs text-muted-foreground">Active project</p>
            </div>
          </div>
        ) : undefined}
      />
    </SidebarPanel>
  );
}
