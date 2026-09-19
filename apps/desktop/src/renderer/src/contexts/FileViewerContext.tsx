import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FilesPage } from '../components/files/FilesPage.js';
import { NO_FILES, activateFile, closeFile as closeTab, openFile as openTab, type OpenFiles } from '../lib/openFiles.js';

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
}

const FileViewerContext = createContext<FileViewerContextValue | null>(null);

export function useFileViewer(): FileViewerContextValue {
  const ctx = useContext(FileViewerContext);
  if (!ctx) {
    return {
      openFile: () => {},
      closeFile: () => {},
      closeAll: () => {},
      activate: () => {},
      activeFilePath: null,
      openFiles: [],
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
  children: ReactNode;
}

export function FileViewerProvider({ docked = false, onDock, onShowDocked, sessionName, onPageShownChange, children }: FileViewerProviderProps) {
  const [files, setFiles] = useState<OpenFiles>(NO_FILES);

  // Docked files stay on screen, so they must not follow the user into another chat (the Files
  // page covers the app and is left by hand).
  const wasDocked = useRef(docked);
  wasDocked.current = docked;
  useEffect(() => { if (wasDocked.current) setFiles(NO_FILES); }, [sessionName]);

  const openFile = useCallback((filePath: string) => {
    if (!filePath || filePath === '/dev/null') return;
    // The dock and the Files page both keep every open file as a tab.
    setFiles(current => openTab(current, filePath));
    if (docked) onShowDocked?.();
  }, [docked, onShowDocked]);

  const closeFile = useCallback((filePath?: string) => {
    setFiles(current => (filePath ?? current.active ? closeTab(current, (filePath ?? current.active)!) : current));
  }, []);
  const closeAll = useCallback(() => setFiles(NO_FILES), []);
  const activate = useCallback((filePath: string) => setFiles(current => activateFile(current, filePath)), []);

  const value = useMemo(
    () => ({ openFile, closeFile, closeAll, activate, activeFilePath: files.active, openFiles: files.paths }),
    [openFile, closeFile, closeAll, activate, files],
  );

  const pageShown = !docked && files.paths.length > 0;
  useEffect(() => { onPageShownChange?.(pageShown); }, [pageShown, onPageShownChange]);

  return (
    <FileViewerContext.Provider value={value}>
      {children}
      {pageShown && <FilesPage onDock={onDock} />}
    </FileViewerContext.Provider>
  );
}
