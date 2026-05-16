import { useState } from 'react';
import { ChevronRight, Folder, Star, X } from 'lucide-react';
import { FolderFileTree } from '../workspace/FolderFileTree.js';
import { cn } from '@lablnet/ui';

interface CoworkFolderListProps {
  primary: string | null;
  connectedDirs: string[];
  compact?: boolean;
  onAddFolders: () => void;
  onRemoveFolder: (path: string) => void;
  onSetPrimaryFolder: (path: string) => void;
}

function folderName(dirPath: string): string {
  const parts = dirPath.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? dirPath;
}

function isSameDir(a: string, b: string | null): boolean {
  if (!b) return false;
  return a.replace(/[/\\]+$/, '') === b.replace(/[/\\]+$/, '');
}

export function CoworkFolderList({
  primary,
  connectedDirs,
  compact = false,
  onAddFolders,
  onRemoveFolder,
  onSetPrimaryFolder,
}: CoworkFolderListProps) {
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set());
  const all = primary
    ? [primary, ...connectedDirs.filter((d) => !isSameDir(d, primary))]
    : [];

  const toggleDir = (dir: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dir)) next.delete(dir);
      else next.add(dir);
      return next;
    });
  };

  if (all.length === 0) {
    return (
      <div className={compact ? 'px-1' : ''}>
        <p className="text-micro text-muted-foreground m-0 mb-2">No folders added yet.</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddFolders();
          }}
          className={cn(
            'w-full rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] font-medium text-brand-lighter cursor-pointer transition border-solid',
            compact ? 'py-2 text-xs' : 'py-2 text-micro'
          )}
        >
          Add folders
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {all.map((dir) => {
        const isPrimary = isSameDir(dir, primary);
        const isOpen = expandedDirs.has(dir);
        return (
          <div
            key={dir}
            className={cn(
              'rounded-lg border bg-white/[0.03] border-white/[0.08]',
              compact ? 'px-2 py-1.5' : 'p-2.5'
            )}
            title={dir}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleDir(dir)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left bg-transparent border-0 cursor-pointer p-0"
              >
                <ChevronRight
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 text-muted-foreground transition',
                    isOpen && 'rotate-90'
                  )}
                />
                <div className="flex h-6 w-6 items-center justify-center rounded bg-brand/15 text-brand-lighter shrink-0">
                  <Folder className="h-3 w-3" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium m-0 text-white">{folderName(dir)}</p>
                  {!compact && (
                    <p className="text-2xs text-muted-foreground m-0 mt-0.5 truncate">
                      {isPrimary ? 'Primary workspace' : 'Connected folder'}
                    </p>
                  )}
                </div>
              </button>
              {!isPrimary && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetPrimaryFolder(dir);
                  }}
                  className="shrink-0 p-1 rounded-md hover:bg-white/[0.08] text-muted-foreground hover:text-brand-lighter bg-transparent border-0 cursor-pointer"
                  title="Set as primary"
                >
                  <Star className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveFolder(dir);
                }}
                className="shrink-0 p-1 rounded-md hover:bg-red-500/10 text-muted-foreground hover:text-red-400 bg-transparent border-0 cursor-pointer"
                title="Remove folder"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {isOpen && <FolderFileTree rootDir={dir} compact={compact} />}
          </div>
        );
      })}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAddFolders();
        }}
        className={cn(
          'w-full rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] font-medium text-brand-lighter cursor-pointer transition border-solid',
          compact ? 'py-2 text-xs mt-1' : 'py-2 text-micro mt-1'
        )}
      >
        Add more folders
      </button>
      <p className="text-2xs text-muted-foreground m-0 px-0.5">
        Tip: hold ⌘ or Ctrl in the picker to select multiple at once.
      </p>
    </div>
  );
}