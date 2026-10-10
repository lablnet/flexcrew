import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PendingWakeUp } from '@flexcrew/core/services/agent/wakeUps.js';
import { wakeUpView, type WakeUpView } from '../lib/wakeUp.js';

/** How often the "in N minutes" text is refreshed while a wake-up is pending. */
const REFRESH_MS = 20_000;

/**
 * The wake-up the open chat's agent set for itself: what the banner says, and Cancel. The host
 * cancels only for the chat that is open.
 */
export function useWakeUp(sessionName: string | undefined, wakeUp: PendingWakeUp | null | undefined): { view: WakeUpView | null; cancel: () => void } {
  const [now, setNow] = useState(() => Date.now());
  const pending = !!wakeUp;

  useEffect(() => {
    if (!pending) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(timer);
  }, [pending, wakeUp?.id]);

  const view = useMemo(() => wakeUpView(wakeUp, now), [wakeUp, now]);
  // The banner goes away when the host reports the wake-up gone; a failed cancel leaves it showing.
  const cancel = useCallback(() => { if (sessionName) void window.agentApi.cancelWakeUp(sessionName).catch(() => undefined); }, [sessionName]);
  return { view, cancel };
}
