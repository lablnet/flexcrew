import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { SubagentDetail, SubagentEntry } from '@flexcrew/core/types/subagent.js';
import { chooseSubagent, chosenSubagent, subscribeSubagentChoice } from '../lib/subagentSelection.js';
import { pickSubagent, subagentPaneView, type SubagentPaneView } from '../lib/subagents.js';
import { useLatestRequest } from './useLatestRequest.js';

/** How often a working specialist's steps and text are read again. */
const FOLLOW_INTERVAL_MS = 700;

/**
 * The Specialists pane: which specialist is shown and what it has done. Its activity is read from
 * the host only while the pane is in front, again and again while the specialist works, and once
 * more when it finishes (for the report).
 */
export function useSubagentPane(sessionName: string | undefined, subagents: readonly SubagentEntry[], visible: boolean): { view: SubagentPaneView; select: (id: string) => void; stop: (id: string) => void } {
  const session = sessionName ?? '';
  const chosen = useSyncExternalStore(subscribeSubagentChoice, () => chosenSubagent(session));
  const shown = pickSubagent(subagents, chosen);
  const shownId = shown?.id;
  const phase = shown?.phase;
  const [detail, setDetail] = useState<SubagentDetail | null>(null);
  const requests = useLatestRequest();

  useEffect(() => {
    if (!visible || !shownId) return;
    const read = async () => {
      const current = requests.begin();
      try {
        const next = await window.agentApi.subagentDetail(shownId);
        if (current()) setDetail(next);
      } catch {
        // The next read tries again; the row's own status still shows.
      }
    };
    void read();
    if (phase !== 'running' && phase !== 'idle') return;
    const timer = setInterval(() => void read(), FOLLOW_INTERVAL_MS);
    return () => clearInterval(timer);
    // Reading again when the phase changes is what fetches the report of a specialist that just finished.
  }, [visible, shownId, phase, requests]);

  const view = useMemo(() => subagentPaneView(subagents, chosen, detail), [subagents, chosen, detail]);
  const select = useCallback((id: string) => { if (session) chooseSubagent(session, id); }, [session]);
  // Stopping is a request: the row changes when the host reports the specialist as ended.
  const stop = useCallback((id: string) => { if (session) void window.agentApi.stopSubagent(session, id).catch(() => undefined); }, [session]);
  return { view, select, stop };
}
