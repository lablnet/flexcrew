import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { memoryGroups, memorySummary, type MemoryGroup } from '../lib/agentMemory.js';
import { useLatestRequest } from './useLatestRequest.js';

export interface AgentMemoryView {
  groups: MemoryGroup[];
  summary: string;
  loading: boolean;
  error: string | null;
  /** The note whose text is shown; null when all are folded. */
  expanded: string | null;
  toggle(name: string): void;
  remove(name: string): void;
}

/**
 * The notes the agent keeps for the open chat's project, read while the dialog is open. The user
 * can read and delete them; only the agent writes them.
 */
export function useAgentMemory(open: boolean, sessionName: string | undefined): AgentMemoryView {
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const requests = useLatestRequest();

  const load = useCallback(async () => {
    if (!sessionName) return;
    const current = requests.begin();
    setLoading(true);
    try {
      const next = await window.agentApi.listAgentMemory(sessionName);
      if (current()) { setNotes(next); setError(null); }
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The notes could not be read.'));
    } finally {
      if (current()) setLoading(false);
    }
  }, [sessionName, requests]);

  useEffect(() => {
    if (!open) return;
    setExpanded(null);
    void load();
  }, [open, load]);

  const remove = useCallback((name: string) => {
    if (!sessionName) return;
    void window.agentApi.deleteAgentMemory(sessionName, name)
      .then(() => load(), failure => setError(ipcErrorMessage(failure, 'The note could not be deleted.')));
  }, [sessionName, load]);

  const toggle = useCallback((name: string) => setExpanded(current => (current === name ? null : name)), []);
  const groups = useMemo(() => memoryGroups(notes), [notes]);
  return { groups, summary: memorySummary(notes.length), loading, error, expanded, toggle, remove };
}
