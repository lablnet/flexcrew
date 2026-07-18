import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileViewerModal } from '../components/modals/FileViewerModal.js';
import { NO_FILES, activateFile, closeFile as closeTab, onlyFile, openFile as openTab, type OpenFiles } from '../lib/openFiles.js';

interface FileViewerContextValue {
  openFile: (filePath: string) => void;
  /** Close a tab (the one in front when no path is given). */
  closeFile: (filePath?: string) => void;
  activate: (filePath: string) => void;
  /** The file in front. */
  activeFilePath: string | null;
  /** Every open file, as tabs (one at a time in the dialog form). */
  openFiles: readonly string[];
}

const FileViewerContext = createContext<FileViewerContextValue | null>(null);

export function useFileViewer(): FileViewerContextValue {
  const ctx = useContext(FileViewerContext);
  if (!ctx) {
    return {
      openFile: () => {},
      closeFile: () => {},
      activate: () => {},
      activeFilePath: null,
      openFiles: [],
    };
  }
  return ctx;
}

interface FileViewerProviderProps {
  /** The files are shown in the dock beside the chat (by `FilePane`), so no dialog is drawn here. */
  docked?: boolean;
  /** Move the open file into the dock. Absent where the chat has no dock. */
  onDock?: () => void;
  /** A file was opened while docked: bring the pane to the front. */
  onShowDocked?: () => void;
  /** The files belong to this chat; another chat starts with none open. */
  sessionName?: string;
  children: ReactNode;
}

export function FileViewerProvider({ docked = false, onDock, onShowDocked, sessionName, children }: FileViewerProviderProps) {
  const [files, setFiles] = useState<OpenFiles>(NO_FILES);

  // Docked files stay on screen, so they must not follow the user into another chat (the dialog
  // form covers the app and is closed by hand, as before).
  const wasDocked = useRef(docked);
  wasDocked.current = docked;
  useEffect(() => { if (wasDocked.current) setFiles(NO_FILES); }, [sessionName]);

  const openFile = useCallback((filePath: string) => {
    if (!filePath || filePath === '/dev/null') return;
    // The dialog shows one file at a time; the dock keeps every file as a tab.
    setFiles(current => (docked ? openTab(current, filePath) : onlyFile(filePath)));
    if (docked) onShowDocked?.();
  }, [docked, onShowDocked]);

  const closeFile = useCallback((filePath?: string) => {
    setFiles(current => (filePath ?? current.active ? closeTab(current, (filePath ?? current.active)!) : current));
  }, []);
  const activate = useCallback((filePath: string) => setFiles(current => activateFile(current, filePath)), []);

  const value = useMemo(
    () => ({ openFile, closeFile, activate, activeFilePath: files.active, openFiles: files.paths }),
    [openFile, closeFile, activate, files],
  );

  return (
    <FileViewerContext.Provider value={value}>
      {children}
      {!docked && <FileViewerModal filePath={files.active} onClose={() => closeFile()} onDock={onDock} />}
    </FileViewerContext.Provider>
  );
}
