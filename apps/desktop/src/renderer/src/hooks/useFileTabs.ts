import { useCallback, useMemo, useRef, useState } from 'react';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { tabLabels, withDirty } from '../lib/openFiles.js';

/** The tabs of the File pane: their names, which have unsaved changes, and opening, switching and closing. */
export function useFileTabs() {
  const { openFiles, activeFilePath, activate, closeFile } = useFileViewer();
  const [dirty, setDirty] = useState<readonly string[]>([]);
  const labels = useMemo(() => tabLabels(openFiles), [openFiles]);
  const markDirty = useCallback((path: string, isDirty: boolean) => setDirty(current => withDirty(current, path, isDirty)), []);
  // One callback per open file that keeps its identity, so a tab's editor is not told about a "new" handler on every render.
  const handlers = useRef(new Map<string, (isDirty: boolean) => void>());
  const dirtyHandler = useCallback((path: string) => {
    let handler = handlers.current.get(path);
    if (!handler) { handler = (isDirty: boolean) => markDirty(path, isDirty); handlers.current.set(path, handler); }
    return handler;
  }, [markDirty]);
  return { paths: openFiles, active: activeFilePath, labels, dirty, markDirty, dirtyHandler, activate, close: closeFile };
}
