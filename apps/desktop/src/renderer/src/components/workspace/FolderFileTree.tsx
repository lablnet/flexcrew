import { ChevronRight, File, Folder, FolderOpen } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { entryLabel, useFolderTree } from '../../hooks/useFolderTree.js';
import { absolutePath } from '../../lib/projectPaths.js';

interface FolderFileTreeProps {
  rootDir: string;
  /** Smaller rows, for a tree inside another list. */
  compact?: boolean;
  /** Fill the room the parent gives instead of stopping at a fixed height. */
  fill?: boolean;
}

const ROW = 'flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent text-left transition hover:bg-white/[0.07]';

/**
 * A folder's files as a tree. A folder opens and closes on click; a file opens in the editor.
 * Reading is in `useFolderTree`; this only draws it.
 */
export function FolderFileTree({ rootDir, compact = false, fill = false }: FolderFileTreeProps) {
  const { entries, expanded, loading, toggle } = useFolderTree(rootDir);
  const { openFile } = useFileViewer();

  const renderLevel = (relativePath: string, depth: number) => {
    const files = entries[relativePath];
    const indent = { paddingLeft: `${depth * 14 + 6}px` };
    if (files === undefined) return loading.has(relativePath) ? <p className="m-0 py-1 text-2xs text-muted-foreground" style={indent}>Loading…</p> : null;
    if (files.length === 0) return <p className="m-0 py-1 text-2xs text-muted-foreground" style={indent}>Empty folder</p>;

    return files.map(file => {
      const label = entryLabel(file.name);
      const childPath = relativePath ? `${relativePath}/${label}` : label;
      const isOpen = expanded.has(childPath);
      return (
        <div key={`${rootDir}:${childPath}`}>
          <button
            type="button"
            onClick={() => (file.isDirectory ? void toggle(childPath) : openFile(absolutePath(rootDir, childPath)))}
            aria-expanded={file.isDirectory ? isOpen : undefined}
            title={file.isDirectory ? childPath : `Open ${childPath}`}
            className={cn(ROW, compact ? 'py-0.5 text-2xs' : 'py-1 text-xs', file.isDirectory ? 'text-white/90' : 'text-subtle hover:text-white')}
            style={indent}
          >
            {file.isDirectory
              ? <ChevronRight className={cn('size-3 shrink-0 text-muted-foreground transition', isOpen && 'rotate-90')} aria-hidden />
              : <span className="w-3 shrink-0" aria-hidden />}
            {file.isDirectory
              ? (isOpen ? <FolderOpen className="size-3.5 shrink-0 text-brand-lighter" aria-hidden /> : <Folder className="size-3.5 shrink-0 text-brand-lighter" aria-hidden />)
              : <File className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />}
            <span className="min-w-0 truncate">{label}</span>
          </button>
          {file.isDirectory && isOpen && renderLevel(childPath, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div role="tree" aria-label="Files" className={cn('py-1', !fill && 'mt-1.5 max-h-64 overflow-y-auto rounded-md border border-white/[0.06] bg-surface-code')}>
      {renderLevel('', 0)}
    </div>
  );
}
