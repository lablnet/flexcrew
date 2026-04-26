import { useEffect, useRef, useState } from 'react';
import { ChevronRight, File, Folder } from 'lucide-react';
import type { WorkspaceFile } from '../../../../shared/types/workspace.js';
import { cn } from '@lablnet/ui';

interface FolderFileTreeProps {
  rootDir: string;
  compact?: boolean;
}

function entryLabel(name: string): string {
  return name.endsWith('/') ? name.slice(0, -1) : name;
}

export function FolderFileTree({ rootDir, compact = false }: FolderFileTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [cache, setCache] = useState<Record<string, WorkspaceFile[]>>({});
  const [loading, setLoading] = useState<Set<string>>(() => new Set());
  const loadedRef = useRef<Set<string>>(new Set());

  const load = async (relativePath: string) => {
    if (loadedRef.current.has(relativePath)) return;
    loadedRef.current.add(relativePath);
    setLoading((prev) => new Set(prev).add(relativePath));
    try {
      const files = await window.agentApi.listFolderFiles(rootDir, relativePath || undefined);
      setCache((prev) => ({ ...prev, [relativePath]: files }));
    } catch {
      setCache((prev) => ({ ...prev, [relativePath]: [] }));
    } finally {
      setLoading((prev) => {
        const next = new Set(prev);
        next.delete(relativePath);
        return next;
      });
    }
  };

  useEffect(() => {
    setCache({});
    setExpanded(new Set());
    loadedRef.current = new Set();
    void load('');
  }, [rootDir]);

  const toggle = async (relativePath: string) => {
    const next = new Set(expanded);
    if (next.has(relativePath)) {
      next.delete(relativePath);
      setExpanded(next);
      return;
    }
    await load(relativePath);
    next.add(relativePath);
    setExpanded(next);
  };

  const renderLevel = (relativePath: string, depth: number) => {
    const files = cache[relativePath];
    if (files === undefined) {
      if (loading.has(relativePath)) {
        return (
          <p className="text-[10px] text-muted-foreground m-0 py-1 pl-2">Loading…</p>
        );
      }
      return null;
    }
    if (files.length === 0) {
      return (
        <p
          className="text-[10px] text-muted-foreground m-0 py-1"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          Empty folder
        </p>
      );
    }

    return files.map((file) => {
      const label = entryLabel(file.name);
      const childPath = relativePath ? `${relativePath}/${label}` : label;
      const isDir = file.isDirectory;
      const isOpen = expanded.has(childPath);

      return (
        <div key={`${rootDir}:${childPath}`}>
          <button
            type="button"
            onClick={() => {
              if (isDir) void toggle(childPath);
            }}
            className={cn(
              'flex w-full items-center gap-1 rounded-md text-left border-0 cursor-pointer transition',
              compact ? 'py-0.5 text-[10px]' : 'py-1 text-[11px]',
              isDir
                ? 'bg-transparent hover:bg-white/[0.06] text-white/90'
                : 'bg-transparent hover:bg-white/[0.04] text-muted-foreground cursor-default'
            )}
            style={{ paddingLeft: `${depth * 12 + 4}px` }}
            title={childPath}
          >
            {isDir ? (
              <ChevronRight
                className={cn(
                  'h-3 w-3 shrink-0 text-muted-foreground transition',
                  isOpen && 'rotate-90'
                )}
              />
            ) : (
              <span className="w-3 shrink-0" />
            )}
            {isDir ? (
              <Folder className="h-3 w-3 shrink-0 text-[#a5b4fc]" />
            ) : (
              <File className="h-3 w-3 shrink-0 text-muted-foreground/70" />
            )}
            <span className="truncate">{label}</span>
          </button>
          {isDir && isOpen && renderLevel(childPath, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="mt-1.5 rounded-md border border-white/[0.06] bg-black/20 py-1 max-h-48 overflow-y-auto">
      {renderLevel('', 0)}
    </div>
  );
}