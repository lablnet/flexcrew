import { useEffect, useRef } from 'react';
import type { CrewActionType } from '../../../shared/types/voice.js';

export type CrewActionHandlers = Record<CrewActionType, () => void>;

/**
 * Route quick actions clicked in the floating Desktop Crew window to the call controller.
 * Subscribes once; the latest handlers are always used, so callers need not memoize them.
 */
export function useCrewActionBridge(handlers: CrewActionHandlers): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!window.agentApi?.onCrewAction) return;
    return window.agentApi.onCrewAction(({ action }) => latest.current[action]?.());
  }, []);
}
