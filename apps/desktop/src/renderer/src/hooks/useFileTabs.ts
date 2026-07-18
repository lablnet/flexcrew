import { useCallback, useMemo, useState } from 'react';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { tabLabels, withDirty } from '../lib/openFiles.js';

/** The tabs of the File pane: their names, which have unsaved changes, and opening, switching and closing. */
export function useFileTabs() {
  const { openFiles, activeFilePath, activate, closeFile } = useFileViewer();
  const [dirty, setDirty] = useState<readonly string[]>([]);
  const labels = useMemo(() => tabLabels(openFiles), [openFiles]);
  const markDirty = useCallback((path: string, isDirty: boolean) => setDirty(current => withDirty(current, path, isDirty)), []);
  return { paths: openFiles, active: activeFilePath, labels, dirty, markDirty, activate, close: closeFile };
}
