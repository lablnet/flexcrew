import type { ReactNode } from 'react';
import type { ContextFile } from '../../../../../shared/types/workspace.js';
import { fileBadge } from './sidebarUtils.js';

interface ContextFileListProps {
  files: ContextFile[];
  emptyMessage: string;
  header?: ReactNode;
}

export function ContextFileList({ files, emptyMessage, header }: ContextFileListProps) {
  return (
    <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
      {header}
      {files.length === 0 ? (
        <p className="text-[11px] text-muted-foreground text-center py-4 m-0">{emptyMessage}</p>
      ) : (
        files.map((item) => (
          <div
            key={item.path}
            className="flex items-center gap-2.5 rounded-lg p-2.5 border bg-white/[0.03] border-white/[0.08] text-white"
            title={item.path}
          >
            <div className="flex h-7 w-7 items-center justify-center rounded bg-[#ec4899]/10 text-[#f472b6] shrink-0 text-xs font-semibold uppercase">
              {fileBadge(item.type)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium m-0">{item.name}</p>
              <p className="text-[10px] text-muted-foreground m-0 mt-0.5 truncate">
                {item.type === 'folder' ? 'Workspace folder' : item.path}
              </p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}