import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceFile } from '../../../shared/types/workspace.js';

/** A folder's entries come back with a trailing slash on directories. */
export const entryLabel = (name: string): string => (name.endsWith('/') ? name.slice(0, -1) : name);

/**
 * A folder tree read one level at a time: a folder's entries are fetched the first time it is
 * opened and kept. Changing `rootDir` starts over. Paths are relative to `rootDir`, `''` being the root.
 */
export function useFolderTree(rootDir: string) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [entries, setEntries] = useState<Readonly<Record<string, WorkspaceFile[]>>>({});
  const [loading, setLoading] = useState<ReadonlySet<string>>(() => new Set());
  const requested = useRef<Set<string>>(new Set());

  const load = useCallback(async (relativePath: string) => {
    if (requested.current.has(relativePath)) return;
    requested.current.add(relativePath);
    setLoading(previous => new Set(previous).add(relativePath));
    try {
      const files = await window.agentApi.listFolderFiles(rootDir, relativePath || undefined);
      setEntries(previous => ({ ...previous, [relativePath]: files }));
    } catch {
      setEntries(previous => ({ ...previous, [relativePath]: [] }));
    } finally {
      setLoading(previous => { const next = new Set(previous); next.delete(relativePath); return next; });
    }
  }, [rootDir]);

  useEffect(() => {
    setEntries({});
    setExpanded(new Set());
    requested.current = new Set();
    void load('');
  }, [rootDir, load]);

  const toggle = useCallback(async (relativePath: string) => {
    if (expanded.has(relativePath)) {
      setExpanded(previous => { const next = new Set(previous); next.delete(relativePath); return next; });
      return;
    }
    await load(relativePath);
    setExpanded(previous => new Set(previous).add(relativePath));
  }, [expanded, load]);

  return { entries, expanded, loading, toggle };
}
