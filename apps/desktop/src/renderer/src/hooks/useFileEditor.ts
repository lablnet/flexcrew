import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import {
  AUTO_SAVE_DELAY_MS, FILE_EDITOR_IDLE, canSave, fileAutoSave, fileEditorReducer, isDirty, shouldAutoSave, wouldLoseChanges,
} from '../lib/fileEditor.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import type { FileChangesState } from '../lib/openFiles.js';

/**
 * The editable file pane: loads the file, tracks edits, auto-saves after a pause (or saves on
 * request), and stops at a conflict until the user picks Override or Discard. The host validates
 * every path and compares revisions; nothing here is trusted by it. `onChangesState` hears whether
 * the file has unsaved changes and whether closing it now would lose them.
 */
export function useFileEditor(filePath: string | null, onChangesState?: (changes: FileChangesState) => void) {
  const [state, dispatch] = useReducer(fileEditorReducer, FILE_EDITOR_IDLE);
  const autoSave = useSyncExternalStore(fileAutoSave.subscribe, fileAutoSave.get);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (!filePath) {
      dispatch({ type: 'close' });
      return;
    }
    let cancelled = false;
    dispatch({ type: 'open', filePath });
    window.agentApi.openEditableFile(filePath).then(
      file => { if (!cancelled) dispatch({ type: 'opened', filePath, file }); },
      error => { if (!cancelled) dispatch({ type: 'open-failed', filePath, message: ipcErrorMessage(error, 'The file could not be opened.') }); },
    );
    return () => { cancelled = true; };
  }, [filePath]);

  /** Send the current text. `override` keeps it over a newer version on disk. */
  const save = useCallback(async (override = false) => {
    const current = latest.current;
    if (current.status !== 'ready' || current.readOnlyReason || current.saving) return;
    if (!override && !canSave(current)) return;
    const sent = current.draft;
    dispatch({ type: 'save-started' });
    try {
      const result = await window.agentApi.saveEditableFile({ filePath: current.fullPath, content: sent, baseRevision: current.revision, override });
      dispatch({ type: 'save-finished', sent, result });
    } catch (error) {
      dispatch({ type: 'save-failed', message: ipcErrorMessage(error, 'The file could not be saved.') });
    }
  }, []);

  // Auto-save once typing pauses. Re-armed by every edit and by a finished save that left newer text.
  const draft = state.status === 'ready' ? state.draft : null;
  const armed = shouldAutoSave(state, autoSave);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => void save(), AUTO_SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [armed, draft, save]);

  /** Save pending text before the pane closes, so auto-save never loses the last keystrokes. */
  const flush = useCallback(async () => {
    if (fileAutoSave.get() && canSave(latest.current)) await save();
  }, [save]);

  // A file replaced by another one (docked pane) is saved the same way a closed one is.
  useEffect(() => () => { void flush(); }, [flush]);

  const dirty = isDirty(state);
  const atRisk = wouldLoseChanges(state, autoSave);
  useEffect(() => { onChangesState?.({ dirty, atRisk }); }, [dirty, atRisk, onChangesState]);

  return {
    state,
    autoSave,
    dirty,
    canSave: canSave(state),
    setAutoSave: fileAutoSave.set,
    edit: useCallback((text: string) => dispatch({ type: 'edit', text }), []),
    save: useCallback(() => void save(), [save]),
    cancel: useCallback(() => dispatch({ type: 'revert' }), []),
    override: useCallback(() => void save(true), [save]),
    discard: useCallback(() => dispatch({ type: 'take-disk-version' }), []),
    flush,
  };
}
