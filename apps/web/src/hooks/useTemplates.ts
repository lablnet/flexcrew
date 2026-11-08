import { useCallback, useState } from 'react';
import type { TemplateInput } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

/** Extraction templates: list, save, delete, and run one now. `onDatasets` is called when a run may have added a dataset. */
export function useTemplates(onDatasets: () => void) {
  const api = useApi();
  const { data, loading, error, reload } = useLoader(() => api.listTemplates(), [api]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const guard = useCallback(async (work: () => Promise<void>) => {
    setActionError(null);
    try { await work(); } catch (e) { setActionError(errorMessage(e)); }
  }, []);

  return {
    templates: data ?? [], loading, error: actionError ?? error, runningId, note,
    save: (input: TemplateInput) => guard(async () => { await api.createTemplate(input); await reload(); }),
    remove: (id: string) => guard(async () => { await api.deleteTemplate(id); await reload(); }),
    run: (id: string) => guard(async () => {
      setRunningId(id); setNote(null);
      try { const result = await api.runTemplate(id); setNote(result.message); await reload(); onDatasets(); } finally { setRunningId(null); }
    }),
  };
}
