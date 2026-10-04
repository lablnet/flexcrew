import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NO_CHANGES, NO_FILES, activateFile, changesOfOpen, closeFile as closeTab, filesWith, keepFiles, openFile as openTab,
  recordChanges, type FileChanges, type FileChangesState, type OpenFiles,
} from '../lib/openFiles.js';

interface OpenFilesOptions {
  /** The files are shown in the dock beside the chat. */
  docked: boolean;
  /** Bring the docked File pane forward (a file was opened while it is docked). */
  onShowDocked?: () => void;
  /** The files belong to this chat; another chat starts with none open. */
  sessionName?: string;
}

/**
 * The files open in the viewer (the dock's File pane or the Files page): which are open, which is
 * in front, what each editor reports about unsaved changes, and when files close on their own.
 * The rules are in `lib/openFiles.ts`; `FileViewerProvider` only shares this with the views.
 */
export function useOpenFiles({ docked, onShowDocked, sessionName }: OpenFilesOptions) {
  const [files, setFiles] = useState<OpenFiles>(NO_FILES);
  const [changes, setChanges] = useState<FileChanges>(NO_CHANGES);

  const dirtyFiles = useMemo(() => filesWith(files.paths, changes, 'dirty'), [files.paths, changes]);
  const atRiskFiles = useMemo(() => filesWith(files.paths, changes, 'atRisk'), [files.paths, changes]);
  // Read by callbacks and effects that must not re-run when these change.
  const atRiskRef = useRef(atRiskFiles);
  atRiskRef.current = atRiskFiles;
  const dockedRef = useRef(docked);
  dockedRef.current = docked;

  // Files belong to one chat: another chat starts with none open. On the Files page, a file whose
  // changes would be lost stays open (its editor keeps the text), so a chat that changes underneath
  // (a deep link, a scheduled run) cannot drop them unasked. Docked files go with their chat's dock.
  const firstSession = useRef(true);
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

  // Reports of closed files are dropped; a file opened again reports afresh from its editor.
  useEffect(() => { setChanges(current => changesOfOpen(current, files.paths)); }, [files.paths]);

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
    setChanges(current => recordChanges(current, filePath, next));
  }, []);

  return { files, dirtyFiles, atRiskFiles, openFile, closeFile, closeAll, activate, reportFile };
}
