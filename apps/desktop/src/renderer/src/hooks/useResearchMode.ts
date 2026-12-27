import { useCallback, useMemo, useState } from 'react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { researchAvailable } from '../lib/research.js';

export interface ResearchMode {
  available: boolean;
  on: boolean;
  busy: boolean;
  /** Why the last change failed, or ''. */
  error: string;
  toggle(): void;
}

/**
 * The open chat's Research switch. The host keeps it per chat and applies it from the next turn;
 * the window only asks for the change and shows what the host reports back in the chat's state.
 */
export function useResearchMode(chat: { sessionName?: string; agentMode?: AgentMode; research?: boolean; viewingScheduleRun?: boolean }): ResearchMode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const available = researchAvailable(chat.agentMode, !!chat.viewingScheduleRun);
  const on = available && chat.research === true;
  const toggle = useCallback(() => {
    if (!chat.sessionName) return;
    setBusy(true);
    setError('');
    window.agentApi.setResearch(chat.sessionName, !on)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not change Research.'))
      .finally(() => setBusy(false));
  }, [chat.sessionName, on]);
  return useMemo(() => ({ available, on, busy, error, toggle }), [available, on, busy, error, toggle]);
}
