import { useCallback, useState } from 'react';
import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import type { DataHubDeleteTarget } from '../components/datahub/DataHubDeleteDialog.js';

export function useDataHubCatalogDelete(
  target: DataHubDeleteTarget,
  sessionName: string,
  onDeleted: (target: DataHubDeleteTarget) => void,
) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmDelete = useCallback(async () => {
    if (!target || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      if (
        typeof window.agentApi.deleteDataHubTemplate !== 'function' ||
        typeof window.agentApi.deleteDataHubDataset !== 'function'
      ) {
        throw new Error(
          'Restart the desktop app to load the updated delete controls. Reloading the page alone does not update Electron preload.',
        );
      }
      if (target.kind === 'template') {
        await window.agentApi.deleteDataHubTemplate(sessionName, target.id);
      } else {
        await window.agentApi.deleteDataHubDataset(sessionName, target.id);
      }
      onDeleted(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }, [target, sessionName, deleting, onDeleted]);

  return { deleting, error, confirmDelete };
}

export function useDataHubScheduleDelete(
  schedule: DataHubSchedule,
  pending: boolean,
  onClose: () => void,
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = useCallback(async () => {
    if (busy || pending) return;
    setBusy(true);
    setError('');
    try {
      await window.agentApi.deleteDataHubSchedule(schedule.sessionName, schedule.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [busy, pending, schedule.sessionName, schedule.id, onClose]);

  return { busy, error, remove };
}
