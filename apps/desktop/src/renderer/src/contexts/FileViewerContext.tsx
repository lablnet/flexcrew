import { createContext, useContext, useState, type ReactNode } from 'react';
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

export function FileViewerProvider({ children }: { children: ReactNode }) {
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);

  const openFile = (filePath: string) => {
    if (!filePath || filePath === '/dev/null') return;
    setActiveFilePath(filePath);
  };

  const closeFile = () => {
    setActiveFilePath(null);
  };

  return (
    <FileViewerContext.Provider value={{ openFile, closeFile, activeFilePath }}>
      {children}
      <FileViewerModal filePath={activeFilePath} onClose={closeFile} />
    </FileViewerContext.Provider>
  );
}

