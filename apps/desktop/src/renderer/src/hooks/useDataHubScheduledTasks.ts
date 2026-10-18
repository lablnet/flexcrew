import { useCallback, useState } from 'react';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';

/** Manages editing, deleting, and manual runs for DataHubScheduledTasks. */
export function useDataHubScheduledTasks() {
  const [editing, setEditing] = useState<{ id: string; template: ExtractionTemplate } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<string | null>(null);

  const edit = useCallback(async (schedule: DataHubSchedule) => {
    setLoading(schedule.id);
    setError('');
    try {
      const template = await window.agentApi.getDataHubTemplate(schedule.templateId);
      if (!template) throw new Error('The saved template was deleted.');
      setEditing({ id: schedule.id, template });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(null);
    }
  }, []);

  const run = useCallback(async (item: DataHubSchedule) => {
    setRequesting(item.id);
    setError('');
    try {
      await window.agentApi.runDataHubSchedule(item.sessionName, item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRequesting(null);
    }
  }, []);

  return {
    editing,
    setEditing,
    deleteId,
    setDeleteId,
    requesting,
    error,
    loading,
    edit,
    run,
  };
}
