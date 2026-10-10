import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ScopedMemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { canSaveDraft, draftOf, memoryGroups, memorySummary, type MemoryDraft, type MemoryGroup, type MemoryRow } from '../lib/agentMemory.js';
import { useLatestRequest } from './useLatestRequest.js';

export interface AgentMemoryView {
  groups: MemoryGroup[];
  summary: string;
  loading: boolean;
  error: string | null;
  toggle(row: MemoryRow): void;
  remove(row: MemoryRow): void;
  /** The note being corrected, or null. */
  draft: MemoryDraft | null;
  /** Whether the draft can be saved now. */
  canSave: boolean;
  saving: boolean;
  edit(row: MemoryRow): void;
  setDraft(patch: Partial<Pick<MemoryDraft, 'description' | 'content'>>): void;
  cancelEdit(): void;
  save(): void;
}

/**
 * The notes the agent keeps for the open chat, read while the dialog is open. The user can read
 * them, correct their text and delete them; the host validates a correction like the agent's own writing.
 */
export function useAgentMemory(open: boolean, sessionName: string | undefined): AgentMemoryView {
  const [notes, setNotes] = useState<ScopedMemoryNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [draft, setDraftState] = useState<MemoryDraft | null>(null);
  const [saving, setSaving] = useState(false);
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
    setDraftState(null);
    void load();
  }, [open, load]);

  const groups = useMemo(() => memoryGroups(notes, expanded), [notes, expanded]);
  const editing = useMemo(() => groups.flatMap(group => group.rows).find(row => row.key === draft?.key) ?? null, [groups, draft]);

  const remove = useCallback((row: MemoryRow) => {
    if (!sessionName) return;
    void window.agentApi.deleteAgentMemory(sessionName, row.scope, row.name)
      .then(() => load(), failure => setError(ipcErrorMessage(failure, 'The note could not be deleted.')));
  }, [sessionName, load]);

  const toggle = useCallback((row: MemoryRow) => {
    setDraftState(null);
    setExpanded(current => (current === row.key ? null : row.key));
  }, []);

  const edit = useCallback((row: MemoryRow) => {
    setExpanded(row.key);
    setDraftState(draftOf(row));
    setError(null);
  }, []);

  const setDraft = useCallback((patch: Partial<Pick<MemoryDraft, 'description' | 'content'>>) => setDraftState(current => (current ? { ...current, ...patch } : current)), []);
  const cancelEdit = useCallback(() => setDraftState(null), []);

  const save = useCallback(() => {
    if (!sessionName || !draft || !editing || !canSaveDraft(draft, editing)) return;
    setSaving(true);
    void window.agentApi.saveAgentMemory(sessionName, editing.scope, { name: editing.name, type: editing.type, description: draft.description, content: draft.content })
      .then(result => {
        // A refusal (too long, looks like a secret) is the host's own sentence for the user.
        if (!result.ok) { setError(result.reason); return; }
        setDraftState(null);
        return load();
      }, failure => setError(ipcErrorMessage(failure, 'The note could not be saved.')))
      .finally(() => setSaving(false));
  }, [sessionName, draft, editing, load]);

  return {
    groups, summary: memorySummary(notes), loading, error, toggle, remove,
    draft, canSave: !!draft && !!editing && canSaveDraft(draft, editing), saving, edit, setDraft, cancelEdit, save,
  };
}
