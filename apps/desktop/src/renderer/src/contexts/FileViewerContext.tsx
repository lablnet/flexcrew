import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FilesPage } from '../components/files/FilesPage.js';
import { NO_FILES, activateFile, closeFile as closeTab, keepFiles, onlyOpen, openFile as openTab, type OpenFiles } from '../lib/openFiles.js';

/** What an open file's editor reports: unsaved text, and whether closing it now would lose that text. */
export interface FileChangesState {
  dirty: boolean;
  atRisk: boolean;
}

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
  const [files, setFiles] = useState<OpenFiles>(NO_FILES);
  const [changes, setChanges] = useState<Readonly<Record<string, FileChangesState>>>({});

  const dirtyFiles = useMemo(() => onlyOpen(files.paths.filter(path => changes[path]?.dirty), files.paths), [files.paths, changes]);
  const atRiskFiles = useMemo(() => onlyOpen(files.paths.filter(path => changes[path]?.atRisk), files.paths), [files.paths, changes]);
  const atRiskRef = useRef(atRiskFiles);
  atRiskRef.current = atRiskFiles;

  // Files belong to one chat: another chat starts with none open. On the Files page, a file whose
  // changes would be lost stays open (its editor keeps the text), so a chat that changes underneath
  // (a deep link, a scheduled run) cannot drop them unasked. Docked files go with their chat's dock.
  const firstSession = useRef(true);
  const dockedRef = useRef(docked);
  dockedRef.current = docked;
  useEffect(() => {
    if (firstSession.current) { firstSession.current = false; return; }
    setFiles(current => (dockedRef.current ? NO_FILES : keepFiles(current, atRiskRef.current)));
  }, [sessionName]);

  // Files that leave the dock for any reason but a new open (another mode without a dock, the
  // pane closed) are closed, rather than jumping onto the Files page over the app.
  const previousDocked = useRef(docked);
  useEffect(() => {
    if (previousDocked.current && !docked) setFiles(NO_FILES);
    previousDocked.current = docked;
  }, [docked]);


  const openFile = useCallback((filePath: string) => {
    if (!filePath || filePath === '/dev/null') return;
    // The dock and the Files page both keep every open file as a tab; the cap never closes unsaved work.
    setFiles(current => openTab(current, filePath, atRiskRef.current));
    if (docked) onShowDocked?.();
  }, [docked, onShowDocked]);

  const closeFile = useCallback((filePath?: string) => {
    setFiles(current => (filePath ?? current.active ? closeTab(current, (filePath ?? current.active)!) : current));
  }, []);
  const closeAll = useCallback(() => setFiles(NO_FILES), []);
  const activate = useCallback((filePath: string) => setFiles(current => activateFile(current, filePath)), []);
  const reportFile = useCallback((filePath: string, next: FileChangesState) => {
    setChanges(current => {
      const known = current[filePath];
      if (known && known.dirty === next.dirty && known.atRisk === next.atRisk) return current;
      return { ...current, [filePath]: next };
    });
  }, []);

  // Reports of closed files are dropped; a file opened again reports afresh from its editor.
  useEffect(() => {
    setChanges(current => {
      const kept = Object.fromEntries(Object.entries(current).filter(([path]) => files.paths.includes(path)));
      return Object.keys(kept).length === Object.keys(current).length ? current : kept;
    });
  }, [files.paths]);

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
