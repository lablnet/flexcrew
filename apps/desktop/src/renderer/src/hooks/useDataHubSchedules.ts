import { useCallback, useEffect, useState } from 'react';

type ScheduleState = Awaited<ReturnType<typeof window.agentApi.dataHubScheduleState>>;
/** Refresh persisted schedule status and the inbox without polling or exposing record data in events. */
export function useDataHubSchedules() {
  const [state, setState] = useState<ScheduleState>({
    schedules: [],
    alerts: [],
    unreadCount: 0,
    pendingIds: [],
  });
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      setState(await window.agentApi.dataHubScheduleState());
      setError('');
    } catch (error) {
      setError(String(error));
    }
  }, []);
  useEffect(() => {
    void refresh();
    return window.agentApi.onDataHubSchedulesChanged?.(() => void refresh());
  }, [refresh]);
  return { ...state, error, refresh };
}
