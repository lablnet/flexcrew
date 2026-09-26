import { useCallback, useEffect, useRef, useState } from 'react';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { filesLostBy, leavesOnEscape, unsavedChangesText, type FilesPageAction } from '../lib/filesPage.js';
import { useFileTabs } from './useFileTabs.js';

interface FilesPageOptions {
  /** Move the files into the dock (absent where the chat has none). */
  onDock?: () => void;
  /** Something is drawn over the page; Escape belongs to it. */
  covered: boolean;
}

/**
 * The Files page: its open files, and leaving it (Back, Escape), docking the files or closing one.
 * Each of these first asks when it would lose changes (`filesLostBy`); otherwise it happens at once.
 * Keyboard focus moves to the page when it opens and back to what had it when it closes.
 */
export function useFilesPage({ onDock, covered }: FilesPageOptions) {
  const tabs = useFileTabs();
  const { closeAll } = useFileViewer();
  const [pending, setPending] = useState<{ action: FilesPageAction; lost: readonly string[] } | null>(null);

  const run = useCallback((action: FilesPageAction) => {
    if (action.kind === 'leave') closeAll();
    else if (action.kind === 'dock') onDock?.();
    else tabs.close(action.path);
  }, [closeAll, onDock, tabs]);

  const request = useCallback((action: FilesPageAction) => {
    const lost = filesLostBy(action, tabs.atRisk);
    if (lost.length > 0) setPending({ action, lost });
    else run(action);
  }, [tabs.atRisk, run]);

  // Kept in refs so the one window listener always sees the current state.
  const leaveRef = useRef(() => request({ kind: 'leave' }));
  leaveRef.current = () => request({ kind: 'leave' });
  const coveredRef = useRef(covered);
  coveredRef.current = covered;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!leavesOnEscape(event, !!document.querySelector('[role="dialog"], [role="alertdialog"]'), coveredRef.current)) return;
      leaveRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Focus: onto the page as it opens, back to the opener (the file link in the chat) as it closes.
  // The app is inert while the page shows, so the return waits a frame for that to lift.
  const backButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    backButton.current?.focus();
    return () => { requestAnimationFrame(() => { if (opener?.isConnected) opener.focus(); }); };
  }, []);

  return {
    tabs,
    backButton,
    leave: () => request({ kind: 'leave' }),
    dock: onDock ? () => request({ kind: 'dock' }) : undefined,
    close: (path: string) => request({ kind: 'close', path }),
    pending: pending ? { text: unsavedChangesText(pending.action, pending.lost, tabs.labels), label: pending.action.kind === 'close' ? 'Close and drop changes' : pending.action.kind === 'dock' ? 'Dock and drop changes' : 'Leave and drop changes' } : null,
    keepEditing: () => setPending(null),
    dropChanges: () => { if (pending) run(pending.action); setPending(null); },
  };
}
