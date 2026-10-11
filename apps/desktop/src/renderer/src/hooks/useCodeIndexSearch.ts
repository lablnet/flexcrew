import { useEffect, useState } from 'react';
import type { SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { NO_FILTERS, SEARCH_DEBOUNCE_MS, searchRequest, type SearchFilters } from '../lib/codeIndexView.js';

/**
 * Searching the open project's symbols as the user types. A search waits for a short pause in typing,
 * and one that is overtaken (by more typing, another chat, or the pane closing) is dropped. It runs
 * again when the index finishes a pass (`refreshKey` changes), so results are never older than the index.
 */
export function useCodeIndexSearch(sessionName: string | undefined, active: boolean, refreshKey: string | undefined, availableLanguages: readonly string[] = []) {
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [hits, setHits] = useState<SymbolHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFilters(NO_FILTERS); }, [sessionName]);
  useEffect(() => {
    if (filters.language !== 'all' && availableLanguages.length > 0 && !availableLanguages.includes(filters.language)) {
      setFilters(current => ({ ...current, language: 'all' }));
    }
  }, [availableLanguages, filters.language]);
  useEffect(() => {
    const request = searchRequest(filters);
    if (!active || !sessionName || !request) { setHits([]); setSearching(false); setFailed(false); return; }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      window.agentApi.codeIndexSearch(request, sessionName)
        .then(found => { if (!cancelled) { setHits(found); setFailed(false); } })
        .catch(() => { if (!cancelled) { setHits([]); setFailed(true); } })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, SEARCH_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionName, active, filters, refreshKey]);
  return { filters, update: (patch: Partial<SearchFilters>) => setFilters(current => ({ ...current, ...patch })), hits, searching, failed };
}
