import { useCallback, useEffect, useRef, useState } from 'react';
import type { CashImport } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceWorkspaceInput, FinanceWorkspaceSummary } from '@flexcrew/core/types/finance.js';

/** Owns catalog I/O and explicit saves; views only edit the draft. */
export function useFinanceWorkspace(active: boolean, sessionName: string) {
  const [workspace, setWorkspace] = useState<FinanceWorkspaceInput | null>(null);
  const [catalog, setCatalog] = useState<FinanceWorkspaceSummary[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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

  useEffect(() => {
    if (!active || dirtyRef.current) return;
    const token = ++request.current;
    setBusy(true);
    void (async () => {
      try {
        const entries = await refresh();
        const sessionId = sessionName.slice('finance-'.length);
        const id = entries.find((entry) => entry.id === sessionId)?.id
          ?? entries.find((entry) => entry.id === selectedWorkspaceId.current)?.id
          ?? entries[0]?.id;
        const next = id ? await window.agentApi.loadFinanceWorkspace(id) : null;
        if (token === request.current) { setWorkspace(next); setDirty(false); setError(''); }
      } catch (failure) { if (token === request.current) setError((failure as Error).message); }
      finally { if (token === request.current) setBusy(false); }
    })();
    return () => { request.current++; };
  }, [active, sessionName, refresh]);

  const select = async (id: string) => {
    setBusy(true); setError('');
    try {
      const next = await window.agentApi.loadFinanceWorkspace(id);
      await window.agentApi.selectFinanceWorkspace(id);
      setWorkspace(next); setDirty(false);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!workspace) return;
    setBusy(true); setError('');
    try {
      const next = await window.agentApi.saveFinanceWorkspace(workspace);
      setWorkspace(next); setDirty(false);
      await refresh();
      const sessionWorkspaceId = sessionName.slice('finance-'.length);
      const belongsToAnotherWorkspace = catalog.some((entry) => entry.id === sessionWorkspaceId && entry.id !== next.id);
      if (!workspace.id || belongsToAnotherWorkspace) await window.agentApi.selectFinanceWorkspace(next.id);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  };

  const update = (patch: Partial<FinanceWorkspaceInput>) => {
    setWorkspace((value) => value ? { ...value, ...patch } : value);
    setDirty(true);
  };

  const importData = (data: CashImport, source: string) => {
    // An import starts a new workspace, keeping prior workspaces and their planning assumptions intact.
    setWorkspace({ name: source.replace(/\.(csv|xlsx)$/i, ''), source, data, budgets: [], scenarios: [] });
    setDirty(true); setError('');
  };

  const discard = async () => {
    if (workspace?.id) await select(workspace.id);
    else { setWorkspace(null); setDirty(false); }
  };

  return { workspace, catalog, dirty, busy, error, setError, select, save, update, importData, discard };
}
