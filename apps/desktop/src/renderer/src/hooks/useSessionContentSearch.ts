import { useEffect, useState } from 'react';
import type { SessionSearchHit } from '@flexcrew/core/types/session.js';
import { MIN_SEARCH_LENGTH } from '@flexcrew/core/services/session/sessionSearch.js';

/**
 * Debounced search through chat message content. Returns the latest hits for the *current* query;
 * slow responses for an earlier query are discarded.
 */
export function useSessionContentSearch(query: string, delayMs = 250) {
  const trimmed = query.trim();
  const active = trimmed.length >= MIN_SEARCH_LENGTH;
  const [hits, setHits] = useState<SessionSearchHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active) { setHits([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await window.agentApi.searchSessions(trimmed);
        if (!cancelled) setHits(result);
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, delayMs);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [trimmed, active, delayMs]);

  return { hits: active ? hits : [], loading: active && loading, active };
}
