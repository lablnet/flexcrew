import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileViewerModal } from '../components/modals/FileViewerModal.js';

interface FileViewerContextValue {
  openFile: (filePath: string) => void;
  closeFile: () => void;
  activeFilePath: string | null;
}

const FileViewerContext = createContext<FileViewerContextValue | null>(null);

export function useFileViewer(): FileViewerContextValue {
  const ctx = useContext(FileViewerContext);
  if (!ctx) {
    return {
      openFile: () => {},
      closeFile: () => {},
      activeFilePath: null,
    };
  }
  return ctx;
}

interface FileViewerProviderProps {
  /** The file is shown in the dock beside the chat (by `FilePane`), so no dialog is drawn here. */
  docked?: boolean;
  /** Move the open file into the dock. Absent where the chat has no dock. */
  onDock?: () => void;
  /** A file was opened while docked: bring the pane to the front. */
  onShowDocked?: () => void;
  /** The file belongs to this chat; another chat starts with none open. */
  sessionName?: string;
  children: ReactNode;
}

export function FileViewerProvider({ docked = false, onDock, onShowDocked, sessionName, children }: FileViewerProviderProps) {
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);

  // A docked file stays on screen, so it must not follow the user into another chat (the dialog
  // form covers the app and is closed by hand, as before).
  const wasDocked = useRef(docked);
  wasDocked.current = docked;
  useEffect(() => { if (wasDocked.current) setActiveFilePath(null); }, [sessionName]);

  const openFile = useCallback((filePath: string) => {
    if (!filePath || filePath === '/dev/null') return;
    setActiveFilePath(filePath);
    if (docked) onShowDocked?.();
  }, [docked, onShowDocked]);

  const closeFile = useCallback(() => setActiveFilePath(null), []);
  const value = useMemo(() => ({ openFile, closeFile, activeFilePath }), [openFile, closeFile, activeFilePath]);

  return (
    <FileViewerContext.Provider value={value}>
      {children}
      {!docked && <FileViewerModal filePath={activeFilePath} onClose={closeFile} onDock={onDock} />}
    </FileViewerContext.Provider>
  );
}
