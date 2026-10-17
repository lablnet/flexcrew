import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { FilesPage } from '../components/files/FilesPage.js';
import { useOpenFiles } from '../hooks/useOpenFiles.js';
import type { FileChangesState } from '../lib/openFiles.js';

export type { FileChangesState } from '../lib/openFiles.js';

interface FileViewerContextValue {
  openFile: (filePath: string) => void;
  /** Close a tab (the one in front when no path is given). */
  closeFile: (filePath?: string) => void;
  /** Close every open file (leaving the Files page). */
  closeAll: () => void;
  activate: (filePath: string) => void;
  /** The file in front. */
  activeFilePath: string | null;
  /** Every open file, as tabs (in the dock or on the Files page). */
  openFiles: readonly string[];
  /** Open files with unsaved changes, and those whose changes a close would lose (`wouldLoseChanges`). */
  dirtyFiles: readonly string[];
  atRiskFiles: readonly string[];
  /** An editor's report about its file. */
  reportFile: (filePath: string, changes: FileChangesState) => void;
}

const FileViewerContext = createContext<FileViewerContextValue | null>(null);

const NO_PATHS: readonly string[] = [];

export function useFileViewer(): FileViewerContextValue {
  const ctx = useContext(FileViewerContext);
  if (!ctx) {
    return {
      openFile: () => {},
      closeFile: () => {},
      closeAll: () => {},
      activate: () => {},
      activeFilePath: null,
      openFiles: NO_PATHS,
      dirtyFiles: NO_PATHS,
      atRiskFiles: NO_PATHS,
      reportFile: () => {},
    };
  }
  return ctx;
}

interface FileViewerProviderProps {
  /** The files are shown in the dock beside the chat (by `FilePane`), so the Files page is not drawn here. */
  docked?: boolean;
  /** Move the open file into the dock. Absent where the chat has no dock. */
  onDock?: () => void;
  /** A file was opened while docked: bring the pane to the front. */
  onShowDocked?: () => void;
  /** The files belong to this chat; another chat starts with none open. */
  sessionName?: string;
  /** The Files page opened or closed (it covers the app, as Settings does). */
  onPageShownChange?: (shown: boolean) => void;
  /** Something is drawn over the Files page (Settings, a call), so its keys belong to that. */
  pageCovered?: boolean;
  children: ReactNode;
}

export function FileViewerProvider({ docked = false, onDock, onShowDocked, sessionName, onPageShownChange, pageCovered = false, children }: FileViewerProviderProps) {
  const { files, dirtyFiles, atRiskFiles, openFile: openInView, closeFile, closeAll, activate, reportFile } = useOpenFiles({ docked, onShowDocked, sessionName });

  // With a dock beside the chat, a file opens as a tab there (the Files page is only for chats without a dock).
  const openFile = useCallback((filePath: string) => {
    if (!docked && onDock) onDock();
    openInView(filePath);
  }, [docked, onDock, openInView]);

  const value = useMemo(
    () => ({ openFile, closeFile, closeAll, activate, activeFilePath: files.active, openFiles: files.paths, dirtyFiles, atRiskFiles, reportFile }),
    [openFile, closeFile, closeAll, activate, files, dirtyFiles, atRiskFiles, reportFile],
  );

  const pageShown = !docked && files.paths.length > 0;
  useEffect(() => { onPageShownChange?.(pageShown); }, [pageShown, onPageShownChange]);

  return (
    <FileViewerContext.Provider value={value}>
      {children}
      {pageShown && <FilesPage onDock={onDock} covered={pageCovered} />}
    </FileViewerContext.Provider>
  );
}
