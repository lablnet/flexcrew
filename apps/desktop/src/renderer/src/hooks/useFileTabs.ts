import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFileViewer, type FileChangesState } from '../contexts/FileViewerContext.js';
import { tabLabels } from '../lib/openFiles.js';

/**
 * The open files as tabs: their names, which have unsaved changes (and which would lose them if
 * closed), and opening, switching and closing. The changes come from the provider, so the dock
 * and the Files page see the same state.
 */
export function useFileTabs() {
  const { openFiles, activeFilePath, activate, closeFile, dirtyFiles, atRiskFiles, reportFile } = useFileViewer();
  const labels = useMemo(() => tabLabels(openFiles), [openFiles]);
  // One callback per open file that keeps its identity, so a tab's editor is not told about a "new" handler on every render.
  const handlers = useRef(new Map<string, (changes: FileChangesState) => void>());
  useEffect(() => {
    for (const path of handlers.current.keys()) if (!openFiles.includes(path)) handlers.current.delete(path);
  }, [openFiles]);
  const changesHandler = useCallback((path: string) => {
    let handler = handlers.current.get(path);
    if (!handler) { handler = (changes: FileChangesState) => reportFile(path, changes); handlers.current.set(path, handler); }
    return handler;
  }, [reportFile]);
  return { paths: openFiles, active: activeFilePath, labels, dirty: dirtyFiles, atRisk: atRiskFiles, changesHandler, activate, close: closeFile };
}
