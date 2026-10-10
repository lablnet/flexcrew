import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SavedRule } from '@flexcrew/core/services/agent/savedRules.js';
import type { SpecialistBranch } from '@flexcrew/core/services/worktree/specialistWorktree.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { branchRow, ruleRow, type BranchRow, type RuleRow } from '../lib/projectHousekeeping.js';
import { useLatestRequest } from './useLatestRequest.js';

/** A branch the user asked to remove and that holds work: what would be lost, waiting for a yes. */
export interface PendingBranchRemoval {
  id: string;
  branch: string;
  lines: string[];
}

export interface ProjectHousekeepingView {
  rules: RuleRow[];
  branches: BranchRow[];
  loading: boolean;
  error: string | null;
  removeRule(id: string): void;
  removeBranch(id: string): void;
  /** Set while a removal waits for the user to confirm the loss. */
  pending: PendingBranchRemoval | null;
  confirmRemoval(): void;
  cancelRemoval(): void;
}

/**
 * The saved approval rules of the open chat's project and the branches specialists left there,
 * read while the dialog is open. Removing a branch that holds work first shows what would be lost.
 */
export function useProjectHousekeeping(open: boolean, sessionName: string | undefined): ProjectHousekeepingView {
  const [rules, setRules] = useState<SavedRule[]>([]);
  const [branches, setBranches] = useState<SpecialistBranch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<(PendingBranchRemoval & { work: { uncommitted: string[]; unpushed: string[] } }) | null>(null);
  const requests = useLatestRequest();

  const load = useCallback(async () => {
    if (!sessionName) return;
    const current = requests.begin();
    setLoading(true);
    try {
      const [nextRules, nextBranches] = await Promise.all([window.agentApi.savedRules(sessionName), window.agentApi.specialistBranches(sessionName)]);
      if (current()) { setRules(nextRules); setBranches(nextBranches); setError(null); }
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'This could not be read.'));
    } finally {
      if (current()) setLoading(false);
    }
  }, [sessionName, requests]);

  useEffect(() => {
    if (!open) return;
    setPending(null);
    void load();
  }, [open, load]);

  const failed = useCallback((failure: unknown) => setError(ipcErrorMessage(failure, 'That did not work. Try again.')), []);

  const removeRule = useCallback((id: string) => {
    if (sessionName) void window.agentApi.removeSavedRule(sessionName, id).then(() => load(), failed);
  }, [sessionName, load, failed]);

  const remove = useCallback((id: string, confirmedLoss?: { uncommitted: string[]; unpushed: string[] }) => {
    if (!sessionName) return;
    void window.agentApi.removeSpecialistBranch(sessionName, id, confirmedLoss).then(result => {
      // It holds work (or the work changed since it was shown): ask, with exactly what is there now.
      if (result.status === 'needs-confirmation') {
        setPending({ id, branch: branches.find(branch => branch.id === id)?.branch ?? id, lines: result.lines, work: result.work });
        return undefined;
      }
      setPending(null);
      return load();
    }, failed);
  }, [sessionName, branches, load, failed]);

  const removeBranch = useCallback((id: string) => remove(id), [remove]);
  const confirmRemoval = useCallback(() => { if (pending) remove(pending.id, pending.work); }, [pending, remove]);
  const cancelRemoval = useCallback(() => setPending(null), []);

  const ruleRows = useMemo(() => rules.map(ruleRow), [rules]);
  const branchRows = useMemo(() => branches.map(branchRow), [branches]);
  return { rules: ruleRows, branches: branchRows, loading, error, removeRule, removeBranch, pending, confirmRemoval, cancelRemoval };
}
