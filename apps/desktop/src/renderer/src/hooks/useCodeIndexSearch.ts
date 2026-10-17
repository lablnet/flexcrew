import { useEffect, useState } from 'react';
import type { SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { NO_FILTERS, SEARCH_DEBOUNCE_MS, browseRequest, isBrowsing, pageView, searchRequest, type SearchFilters } from '../lib/codeIndexView.js';

/**
 * The open project's symbols. With text typed they are searched; with none they are listed a page
 * at a time (`browsing`), so the pane is never empty. A change of text or filter goes back to the
 * first page. A request waits for a short pause in typing, and one that is overtaken (by more
 * typing, another chat, or the pane closing) is dropped. It runs again when the index finishes a
 * pass (`refreshKey` changes), so results are never older than the index.
 */
export function useCodeIndexSearch(sessionName: string | undefined, active: boolean, refreshKey: string | undefined, availableLanguages: readonly string[] = []) {
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [page, setPage] = useState(0);
  const [hits, setHits] = useState<SymbolHit[]>([]);
  const [total, setTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const browsing = isBrowsing(filters);
  useEffect(() => { setFilters(NO_FILTERS); setPage(0); }, [sessionName]);
  useEffect(() => {
    if (filters.language !== 'all' && availableLanguages.length > 0 && !availableLanguages.includes(filters.language)) {
      setFilters(current => ({ ...current, language: 'all' }));
    }
  }, [availableLanguages, filters.language]);
  useEffect(() => {
    if (!active || !sessionName) { setHits([]); setTotal(0); setSearching(false); setFailed(false); return; }
    let cancelled = false;
    const done = (found: SymbolHit[], count: number) => { if (!cancelled) { setHits(found); setTotal(count); setFailed(false); } };
    const fail = () => { if (!cancelled) { setHits([]); setTotal(0); setFailed(true); } };
    const finish = () => { if (!cancelled) setSearching(false); };
    setSearching(true);
    const request = searchRequest(filters);
    // A listing needs no pause to wait for; typing does.
    const timer = setTimeout(() => {
      if (request) {
        window.agentApi.codeIndexSearch(request, sessionName).then(found => done(found, found.length)).catch(fail).finally(finish);
      } else {
        window.agentApi.codeIndexBrowse(browseRequest(filters, page), sessionName).then(result => done(result.hits, result.total)).catch(fail).finally(finish);
      }
    }, request ? SEARCH_DEBOUNCE_MS : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionName, active, filters, page, refreshKey]);
  // The last page can disappear when the project shrinks: step back to one that exists.
  useEffect(() => {
    if (browsing && !searching && page > 0 && hits.length === 0 && total > 0) setPage(Math.max(0, pageView(0, 0, total).pages - 1));
  }, [browsing, searching, page, hits.length, total]);
  return {
    filters,
    update: (patch: Partial<SearchFilters>) => { setFilters(current => ({ ...current, ...patch })); setPage(0); },
    hits, total, searching, failed, browsing, page, setPage,
    pager: browsing ? pageView(page, hits.length, total) : undefined,
  };
}
