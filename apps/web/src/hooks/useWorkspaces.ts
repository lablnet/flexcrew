import { useCallback, useState } from 'react';
import type { Workspace } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export interface WorkspacesApi {
  workspaces: Workspace[];
  loading: boolean;
  error: string | null;
  create: (name: string) => Promise<Workspace | null>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export function useWorkspaces(): WorkspacesApi {
  const api = useApi();
  const { data, loading, error, reload } = useLoader(() => api.listWorkspaces(), [api]);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | null> => {
    setActionError(null);
    try { const result = await work(); await reload(); return result; }
    catch (e) { setActionError(errorMessage(e)); return null; }
  }, [reload]);

  return {
    workspaces: data ?? [], loading, error: actionError ?? error,
    create: (name) => run(() => api.createWorkspace(name)),
    rename: async (id, name) => { await run(() => api.renameWorkspace(id, name)); },
    remove: async (id) => { await run(() => api.deleteWorkspace(id)); },
  };
}
