import { useCallback, useState } from 'react';
import type { ScheduleRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

/** Postgres-backed CRUD and on-demand webhook run for Web Scheduled Tasks (`/schedules`). */
export function useSchedules() {
  const api = useApi();
  const { data, loading, error, setData } = useLoader(() => api.listSchedules(), [api]);
  const schedules = data ?? [];
  const [actionError, setActionError] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const add = useCallback(async (input: Pick<ScheduleRecord, 'name' | 'cron' | 'prompt' | 'webhookUrl'> & { model?: string }) => {
    if (!input.name.trim() || !input.prompt.trim()) return;
    setActionError(null);
    try {
      const created = await api.createSchedule({
        name: input.name.trim(),
        cron: input.cron.trim() || '0 9 * * 1-5',
        prompt: input.prompt.trim(),
        webhookUrl: input.webhookUrl.trim(),
        model: input.model?.trim() ?? '',
      });
      setData([created, ...schedules]);
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, schedules, setData]);

  const toggle = useCallback(async (id: string, current: boolean) => {
    setActionError(null);
    try {
      const updated = await api.updateSchedule(id, { enabled: !current });
      setData(schedules.map((s) => s.id === id ? updated : s));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, schedules, setData]);

  const runNow = useCallback(async (id: string) => {
    setActionError(null);
    setRunningId(id);
    try {
      const { schedule } = await api.runSchedule(id);
      setData(schedules.map((s) => s.id === id ? schedule : s));
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setRunningId(null);
    }
  }, [api, schedules, setData]);

  const remove = useCallback(async (id: string) => {
    setActionError(null);
    try {
      await api.deleteSchedule(id);
      setData(schedules.filter((s) => s.id !== id));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, schedules, setData]);

  return { schedules, loading, runningId, error: actionError ?? error, add, toggle, runNow, remove };
}
