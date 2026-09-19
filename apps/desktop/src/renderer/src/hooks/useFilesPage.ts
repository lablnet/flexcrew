import { useCallback, useEffect, useRef, useState } from 'react';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { leaveDecision, leavesOnEscape, unsavedChangesText } from '../lib/filesPage.js';
import { useFileTabs } from './useFileTabs.js';

/**
 * The Files page: its open files, and leaving it (Back, Escape). Leaving closes every file; when
 * some have unsaved changes (Auto-save off) it asks first instead.
 */
export function useFilesPage() {
  const tabs = useFileTabs();
  const { closeAll } = useFileViewer();
  const [confirming, setConfirming] = useState(false);

  const leave = useCallback(() => {
    if (leaveDecision(tabs.dirty) === 'confirm') setConfirming(true);
    else closeAll();
  }, [tabs.dirty, closeAll]);

  // Kept in a ref so the one window listener always sees the current files.
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!leavesOnEscape(event, !!document.querySelector('[role="dialog"], [role="alertdialog"]'))) return;
      leaveRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return {
    tabs,
    leave,
    confirming,
    confirmText: unsavedChangesText(tabs.dirty, tabs.labels),
    keepEditing: () => setConfirming(false),
    dropAndLeave: () => { setConfirming(false); closeAll(); },
  };
}
