import { useCallback, useEffect, useRef, useState } from 'react';
import type { CashImport } from '@flexcrew/core/services/finance/analysis.js';
import {
  addHolding, addTransaction, applyFinanceProposal, deleteTransaction, importHoldings, removeBudget, removeHolding, removeScenario,
  setBudget, setWorkspaceName, updateHolding, updateTransaction, upsertScenario,
} from '@flexcrew/core/services/finance/edits.js';
import type {
  FinanceBudget, FinanceHoldingInput, FinanceProposal, FinanceScenario, FinanceTransactionInput, FinanceWorkspaceInput, FinanceWorkspaceSummary,
} from '@flexcrew/core/types/finance.js';

/** Draft edit actions. Each applies a core edit service function, or throws a readable validation error. */
export interface FinanceDraftEdits {
  addTransaction(input: FinanceTransactionInput): void;
  updateTransaction(sourceRow: number, input: FinanceTransactionInput): void;
  deleteTransaction(sourceRow: number): void;
  setBudget(budget: FinanceBudget): void;
  removeBudget(month: string, category: string): void;
  upsertScenario(scenario: FinanceScenario): void;
  removeScenario(id: string): void;
  addHolding(input: FinanceHoldingInput): void;
  updateHolding(id: string, input: FinanceHoldingInput): void;
  removeHolding(id: string): void;
  /** Positions from a brokerage statement: update matching symbols, or replace every holding. */
  importHoldings(positions: FinanceHoldingInput[], mode: 'update' | 'replace'): void;
  setName(name: string): void;
}

export interface FinanceDeletion {
  open: boolean;
  deleting: boolean;
  error: string;
}

const closedDeletion: FinanceDeletion = { open: false, deleting: false, error: '' };

/** The workspace id a Finance chat belongs to ('finance-<id>'); empty for any other session name. */
const SESSION_PREFIX = 'finance-';
const workspaceIdOfSession = (sessionName: string) => (sessionName.startsWith(SESSION_PREFIX) ? sessionName.slice(SESSION_PREFIX.length) : '');

/** Owns catalog I/O, the unsaved draft and explicit saves/deletes; views only call its actions. */
export function useFinanceWorkspace(active: boolean, sessionName: string) {
  const [workspace, setWorkspace] = useState<FinanceWorkspaceInput | null>(null);
  const [catalog, setCatalog] = useState<FinanceWorkspaceSummary[]>([]);
  const [dirty, setDirty] = useState(false);
  // Counts operations in flight so one finishing (or being superseded) never clears another's busy state.
  const [inFlight, setInFlight] = useState(0);
  const busy = inFlight > 0;
  const [error, setError] = useState('');
  const [appliedProposalIds, setAppliedProposalIds] = useState<ReadonlySet<string>>(new Set());
  const [savedProposalIds, setSavedProposalIds] = useState<readonly string[]>([]);
  const [deletion, setDeletion] = useState<FinanceDeletion>(closedDeletion);
  const request = useRef(0);
  const dirtyRef = useRef(dirty);
  const selectedWorkspaceId = useRef(workspace?.id);
  dirtyRef.current = dirty;
  selectedWorkspaceId.current = workspace?.id;

  const refresh = useCallback(async () => {
    const entries = await window.agentApi.listFinanceWorkspaces();
    setCatalog(entries);
    return entries;
  }, []);

  /** Show `next` as a clean (saved or empty) state; proposals approved into the old draft are dropped. */
  const showClean = (next: FinanceWorkspaceInput | null) => {
    dirtyRef.current = false;
    setWorkspace(next); setDirty(false); setAppliedProposalIds(new Set());
    // A delete confirmation belongs to the workspace it was opened for, never to whatever opens next.
    setDeletion(closedDeletion);
  };

  /** Invalidate any in-flight catalog load so it cannot overwrite what the user just did. Returns the new token. */
  const cancelPendingLoad = () => ++request.current;

  const track = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    setInFlight((count) => count + 1);
    try { return await work(); } finally { setInFlight((count) => count - 1); }
  }, []);

  useEffect(() => {
    if (!active || dirtyRef.current) return;
    const token = cancelPendingLoad();
    void track(async () => {
      try {
        const entries = await refresh();
        const sessionId = workspaceIdOfSession(sessionName);
        const id = entries.find((entry) => entry.id === sessionId)?.id
          ?? entries.find((entry) => entry.id === selectedWorkspaceId.current)?.id
          ?? entries[0]?.id;
        const next = id ? await window.agentApi.loadFinanceWorkspace(id) : null;
        // A draft started while this load was in flight (sample, import, edit) must never be replaced.
        if (token === request.current && !dirtyRef.current) { showClean(next); setError(''); }
      } catch (failure) { if (token === request.current) setError((failure as Error).message); }
    });
    return () => { cancelPendingLoad(); };
  }, [active, sessionName, refresh, track]);

  const select = (id: string) => {
    // A later selection (or any other action) supersedes this one; its result is then dropped.
    const token = cancelPendingLoad();
    setError('');
    return track(async () => {
      try {
        const next = await window.agentApi.loadFinanceWorkspace(id);
        if (token !== request.current) return;
        await window.agentApi.selectFinanceWorkspace(id);
        if (token === request.current) showClean(next);
      } catch (failure) { if (token === request.current) setError((failure as Error).message); }
    });
  };

  const save = () => {
    if (!workspace) return Promise.resolve();
    const token = cancelPendingLoad();
    setError('');
    return track(async () => {
      try {
        const next = await window.agentApi.saveFinanceWorkspace(workspace);
        // Proposals applied into this draft are now part of saved data.
        setSavedProposalIds([...appliedProposalIds]);
        // The save itself always stands; the view only follows it if the user has not moved elsewhere.
        if (token === request.current) showClean(next);
        const entries = await refresh();
        if (token !== request.current) return;
        const sessionWorkspaceId = workspaceIdOfSession(sessionName);
        // Judged on the fresh catalog: the one captured before the save may be out of date.
        const belongsToAnotherWorkspace = entries.some((entry) => entry.id === sessionWorkspaceId && entry.id !== next.id);
        if (!workspace.id || belongsToAnotherWorkspace) await window.agentApi.selectFinanceWorkspace(next.id);
      } catch (failure) { setError((failure as Error).message); }
    });
  };

  /** Replace the draft with an edited copy; marked dirty synchronously so in-flight loads see it. */
  const commitDraft = (next: FinanceWorkspaceInput) => {
    dirtyRef.current = true;
    setWorkspace(next); setDirty(true);
  };

  const edit = (change: (draft: FinanceWorkspaceInput) => FinanceWorkspaceInput) => {
    if (!workspace) throw new Error('Open or import a workspace first.');
    commitDraft(change(workspace));
  };

  const edits: FinanceDraftEdits = {
    addTransaction: (input) => edit((draft) => addTransaction(draft, input)),
    updateTransaction: (sourceRow, input) => edit((draft) => updateTransaction(draft, sourceRow, input)),
    deleteTransaction: (sourceRow) => edit((draft) => deleteTransaction(draft, sourceRow)),
    setBudget: (budget) => edit((draft) => setBudget(draft, budget)),
    removeBudget: (month, category) => edit((draft) => removeBudget(draft, month, category)),
    upsertScenario: (scenario) => edit((draft) => upsertScenario(draft, scenario)),
    removeScenario: (id) => edit((draft) => removeScenario(draft, id)),
    addHolding: (input) => edit((draft) => addHolding(draft, input)),
    updateHolding: (id, input) => edit((draft) => updateHolding(draft, id, input)),
    removeHolding: (id) => edit((draft) => removeHolding(draft, id)),
    importHoldings: (positions, mode) => edit((draft) => importHoldings(draft, positions, mode)),
    setName: (name) => edit((draft) => setWorkspaceName(draft, name)),
  };

  const importData = (data: CashImport, source: string) => {
    // An import starts a new workspace, keeping prior workspaces and their planning assumptions intact.
    cancelPendingLoad();
    setDeletion(closedDeletion);
    setAppliedProposalIds(new Set());
    commitDraft({ name: source.replace(/\.(csv|xlsx)$/i, ''), source, data, budgets: [], scenarios: [] });
    setError('');
  };

  /**
   * Apply an approved agent proposal to the draft through the shared core edit service.
   * Returns the updated draft, or null (with a visible error) when it no longer applies.
   */
  const applyProposal = (proposal: FinanceProposal): FinanceWorkspaceInput | null => {
    if (!workspace) { setError('Open the workspace this proposal belongs to before approving it.'); return null; }
    try {
      const next = applyFinanceProposal(workspace, proposal);
      commitDraft(next);
      setAppliedProposalIds((ids) => new Set([...ids, proposal.id]));
      setError('');
      return next;
    } catch (failure) {
      setError(`Could not apply the proposal: ${(failure as Error).message}`);
      return null;
    }
  };

  const requestDelete = () => { if (workspace?.id && !dirty) setDeletion({ open: true, deleting: false, error: '' }); };
  const cancelDelete = () => { if (!deletion.deleting) setDeletion(closedDeletion); };

  /**
   * Permanently delete the selected saved workspace after the user confirmed, then open the next
   * saved workspace, or a fresh Finance conversation when none remain.
   */
  const confirmDelete = async () => {
    if (!workspace?.id || workspace.revision === undefined || deletion.deleting) return;
    const { id, revision } = workspace;
    const token = cancelPendingLoad();
    setDeletion({ open: true, deleting: true, error: '' });
    setError('');
    await track(async () => {
      try {
        await window.agentApi.deleteFinanceWorkspace(id, revision);
      } catch (failure) {
        // Stale revision or a lock: keep the workspace and show the reason in the dialog.
        setDeletion({ open: true, deleting: false, error: (failure as Error).message });
        return;
      }
      // The workspace is gone: never keep showing it, even if opening the next one fails.
      setDeletion(closedDeletion);
      showClean(null);
      try {
        const entries = await refresh();
        // If the user switched chats meanwhile, leave their new view alone.
        if (token !== request.current) return;
        if (entries[0]) {
          const next = await window.agentApi.loadFinanceWorkspace(entries[0].id);
          if (token !== request.current) return;
          await window.agentApi.selectFinanceWorkspace(next.id);
          if (token === request.current) showClean(next);
        } else {
          await window.agentApi.newSession('finance');
        }
      } catch (failure) {
        setError(`Workspace deleted, but the next one could not be opened: ${(failure as Error).message}`);
      }
    });
  };

  const discard = async () => {
    if (workspace?.id) await select(workspace.id);
    else { cancelPendingLoad(); showClean(null); }
  };

  return {
    workspace, catalog, dirty, busy, error, setError, select, save, edits, importData, discard,
    applyProposal, appliedProposalIds, savedProposalIds,
    deletion, requestDelete, cancelDelete, confirmDelete,
  };
}
