import { turnChangesAsPatch } from '@flexcrew/core/services/timeline/turnPatch.js';
import { useCallback, useEffect, useState } from 'react';
import type { TimelineView, TurnChangeView } from '../../../shared/types/timeline.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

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
  }, [open, selected]);

  const fork = useCallback(async (turn: number) => {
    setBusy(true);
    setError(null);
    try {
      const { sessionName: forked } = await window.agentApi.forkFromTurn(turn);
      onForked(forked);
      onClose();
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The fork could not be created.'));
    } finally {
      setBusy(false);
    }
  }, [onForked, onClose]);

  /** Copy the selected turn's changes as one patch. */
  const [copied, setCopied] = useState(false);
  const copyPatch = useCallback(async () => {
    if (changes.length === 0) return;
    try {
      await navigator.clipboard.writeText(turnChangesAsPatch(changes));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('The patch could not be copied.');
    }
  }, [changes]);

  return {
    copied, copyPatch,
    view, loading, busy, error,
    selected, select: setSelected,
    changes,
    change: changes.find(entry => entry.path === selectedPath) ?? null,
    selectPath: setSelectedPath,
    fork,
  };
}

export type TimelineController = ReturnType<typeof useTimeline>;
