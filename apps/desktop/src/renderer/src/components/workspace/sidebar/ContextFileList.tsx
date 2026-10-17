import type { ReactNode } from 'react';
import type { ContextFile } from '../../../../../shared/types/workspace.js';
import { useFileViewer } from '../../../contexts/FileViewerContext.js';
import { fileBadge } from './sidebarUtils.js';

interface ContextFileListProps {
  files: ContextFile[];
  emptyMessage: string;
  header?: ReactNode;
}

/** The files the agent has touched. A file opens in the editor on click; a folder is only listed. */
export function ContextFileList({ files, emptyMessage, header }: ContextFileListProps) {
  const { openFile } = useFileViewer();
  return (
    <div className="space-y-2">
      {header}
      {files.length === 0 ? (
        <p className="text-micro text-muted-foreground text-center py-4 m-0">{emptyMessage}</p>
      ) : (
        files.map((item) => {
          const isFolder = item.type === 'folder' || item.type === 'dir';
          return (
            <button
              key={item.path}
              type="button"
              disabled={isFolder}
              onClick={() => openFile(item.path)}
              title={isFolder ? item.path : `Open ${item.path}`}
              className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-white/[0.03] p-2.5 text-left text-white transition enabled:hover:bg-white/[0.08] disabled:cursor-default"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-pink-500/10 text-xs font-semibold uppercase text-pink-400">
                {fileBadge(item.type)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-xs font-medium">{item.name}</p>
                <p className="m-0 mt-0.5 truncate text-2xs text-muted-foreground">{isFolder ? 'Workspace folder' : item.path}</p>
              </div>
            </button>
          );
        })
      )}
    </div>
  );
}