import { useCopyToClipboard } from '@flexcrew/ui';
import { turnChangesAsPatch } from '@flexcrew/core/services/timeline/turnPatch.js';
import { useCallback, useEffect, useState } from 'react';
import type { TimelineView, TurnChangeView } from '../../../shared/types/timeline.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useLatestRequest } from './useLatestRequest.js';

interface TimelineOptions {
  open: boolean;
  sessionName: string | undefined;
  /** Called with the new chat's name after a fork (the host has already opened it). */
  onForked: (sessionName: string) => void;
  onClose: () => void;
}

/**
 * The Timeline of the open Code chat: its turns, the changes of the selected turn, and "fork from
 * here". Rules are in core and `lib/timeline.ts`; this only calls the host.
 */
export function useTimeline({ open, sessionName, onForked, onClose }: TimelineOptions) {
  const [view, setView] = useState<TimelineView | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [changes, setChanges] = useState<TurnChangeView[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    setLoading(true);
    setError(null);
    void window.agentApi.timelineView().then(next => {
      if (stale) return;
      setView(next);
      // Start on the latest turn.
      setSelected(next.turns.length ? next.turns[next.turns.length - 1]!.index : null);
    }, failure => {
      if (!stale) { setView(null); setError(ipcErrorMessage(failure, 'The timeline could not be loaded.')); }
    }).finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [open, sessionName]);

  useEffect(() => {
    if (!open || selected === null) { setChanges([]); setSelectedPath(null); return; }
    let stale = false;
    void window.agentApi.timelineChanges(selected).then(next => {
      if (stale) return;
      setChanges(next);
      setSelectedPath(next[0]?.path ?? null);
    }, failure => {
      if (!stale) { setChanges([]); setError(ipcErrorMessage(failure, 'That turn\'s changes could not be loaded.')); }
    });
    return () => { stale = true; };
    // `sessionName`: another chat may have a turn with the same number; its diff must be read again.
  }, [open, selected, sessionName]);

  // A pending "restore files" confirmation and its result belong to one chat.
  useEffect(() => { setConfirmRestore(null); setNotice(null); }, [sessionName]);

  // An answer that arrives after another chat was opened belongs to the old chat's timeline.
  const requests = useLatestRequest();
  // The invalidated fork/restore can no longer clear `busy` itself, so the switch does.
  useEffect(() => { requests.invalidate(); setBusy(false); setError(null); }, [sessionName, requests]);

  const fork = useCallback(async (turn: number) => {
    const current = requests.begin();
    setBusy(true);
    setError(null);
    try {
      const { sessionName: forked } = await window.agentApi.forkFromTurn(turn, sessionName);
      // The fork exists whatever happened meanwhile, so it is still opened.
      onForked(forked);
      onClose();
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The fork could not be created.'));
    } finally {
      if (current()) setBusy(false);
    }
  }, [onForked, onClose, requests, sessionName]);

  /** Two steps: the first click asks, the second restores. The host saves what it replaces. */
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const restore = useCallback(async (turn: number) => {
    if (confirmRestore !== turn) { setConfirmRestore(turn); setNotice(null); return; }
    const current = requests.begin();
    setBusy(true);
    setError(null);
    try {
      const result = await window.agentApi.restoreFilesToTurn(turn, sessionName);
      // The files were restored in the chat that was open; another chat's box and notice are left alone.
      if (!current()) return;
      setConfirmRestore(null);
      setNotice(`${result.restored + result.removed} file${result.restored + result.removed === 1 ? '' : 's'} restored.${result.backup ? ` What was replaced is saved in ${result.backup}.` : ''}`);
      // The assistant does not see the disk change by itself: the note is put in the box, never sent.
      dispatchAppCommand({ type: 'prefill-composer', text: result.note });
      const next = await window.agentApi.timelineChanges(turn);
      if (current()) setChanges(next);
    } catch (failure) {
      if (!current()) return;
      setConfirmRestore(null);
      setError(ipcErrorMessage(failure, 'The files could not be restored.'));
    } finally {
      if (current()) setBusy(false);
    }
  }, [confirmRestore, requests, sessionName]);

  /** Copy the selected turn's changes as one patch. */
  const { copied, copy } = useCopyToClipboard();
  const copyPatch = useCallback(async () => {
    if (changes.length === 0) return;
    await copy(turnChangesAsPatch(changes));
  }, [changes, copy]);

  return {
    copied, copyPatch,
    view, loading, busy, error,
    selected, select: (turn: number | null) => { setSelected(turn); setConfirmRestore(null); setNotice(null); },
    confirmRestore, restore, notice, cancelRestore: () => setConfirmRestore(null),
    changes,
    change: changes.find(entry => entry.path === selectedPath) ?? null,
    selectPath: setSelectedPath,
    fork,
  };
}

export type TimelineController = ReturnType<typeof useTimeline>;
