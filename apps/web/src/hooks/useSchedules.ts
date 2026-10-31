import { useCallback, useState } from 'react';

export interface WebSchedule {
  id: string;
  name: string;
  cron: string;
  prompt: string;
  webhookUrl: string;
  enabled: boolean;
  createdAt: string;
}

const STORAGE_KEY = 'flexcrew.web.schedules.v1';

function loadSchedules(): WebSchedule[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as WebSchedule[]) : [];
  } catch {
    return [];
  }
}

/** State and CRUD actions for Web Scheduled Tasks (`/schedules`). */
export function useSchedules() {
  const [schedules, setSchedules] = useState<WebSchedule[]>(loadSchedules);

  const persist = useCallback((next: WebSchedule[]) => {
    setSchedules(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);

  const add = useCallback((input: Omit<WebSchedule, 'id' | 'enabled' | 'createdAt'>) => {
    if (!input.name.trim() || !input.prompt.trim()) return;
    persist([
      {
        id: crypto.randomUUID(),
        name: input.name.trim(),
        cron: input.cron.trim() || '0 9 * * 1-5',
        prompt: input.prompt.trim(),
        webhookUrl: input.webhookUrl.trim(),
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      ...schedules,
    ]);
  }, [persist, schedules]);

  const toggle = useCallback((id: string) => {
    persist(schedules.map((s) => s.id === id ? { ...s, enabled: !s.enabled } : s));
  }, [persist, schedules]);

  const remove = useCallback((id: string) => {
    persist(schedules.filter((s) => s.id !== id));
  }, [persist, schedules]);

  return { schedules, add, toggle, remove };
}
