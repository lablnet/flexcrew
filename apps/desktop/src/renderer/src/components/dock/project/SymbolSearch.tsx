import { Search } from 'lucide-react';
import type { CodeIndexStatus, SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { KIND_FILTERS, KIND_LABEL, hitLocation, searchHint, type SearchFilters } from '../../../lib/codeIndexView.js';

const CHIP = 'cursor-pointer whitespace-nowrap rounded-md border px-2 py-0.5 text-xs';

/** Find a function, class or type by name in any style, narrow by kind and language, and open it. */
export function SymbolSearch({ status, canSearch, filters, hits, searching, failed, onChange, onOpen }: {
  status: CodeIndexStatus; canSearch: boolean; filters: SearchFilters; hits: SymbolHit[]; searching: boolean; failed: boolean;
  onChange: (patch: Partial<SearchFilters>) => void; onOpen: (hit: SymbolHit) => void;
}) {
  const hint = searchHint({ canSearch, typed: filters.query, searching, results: hits.length, failed });
  return (
    <section aria-label="Find a symbol" className="space-y-2">
      <label className="relative block">
        <Search size={15} className="pointer-events-none absolute left-2.5 top-2.5 text-subtle" aria-hidden />
        <input
          type="search" value={filters.query} disabled={!canSearch} onChange={event => onChange({ query: event.target.value })}
          placeholder="Find a function, class or type" aria-label="Find a symbol"
          className="h-9 w-full min-w-0 rounded-lg border border-white/10 bg-white/[0.04] pl-8 pr-2 text-sm text-white outline-none placeholder:text-subtle focus:border-indigo-400 disabled:opacity-50"
        />
      </label>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Kind of symbol">
        {KIND_FILTERS.map(kind => (
          <button key={kind.id} type="button" aria-pressed={filters.kind === kind.id} disabled={!canSearch} onClick={() => onChange({ kind: kind.id })}
            className={`${CHIP} ${filters.kind === kind.id ? 'border-indigo-400 bg-indigo-500/20 text-white' : 'border-white/10 text-subtle hover:text-white'}`}>{kind.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select aria-label="Language" value={filters.language} disabled={!canSearch} onChange={event => onChange({ language: event.target.value })}
          className="h-7 min-w-0 max-w-full rounded-md border border-white/10 bg-surface-elevated px-1.5 text-xs text-white">
          <option value="all">All languages</option>
          {status.languages.map(language => <option key={language.id} value={language.id}>{language.name}</option>)}
        </select>
        <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-subtle">
          <input type="checkbox" checked={filters.exportedOnly} disabled={!canSearch} onChange={event => onChange({ exportedOnly: event.target.checked })} />
          Exported only
        </label>
      </div>
      {hint && <p role="status" className="m-0 text-xs text-subtle">{hint}</p>}
      {hits.length > 0 && (
        <ul className="m-0 flex list-none flex-col divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/10 p-0" aria-label="Matching symbols">
          {hits.map(hit => (
            <li key={hit.id}>
              <button type="button" onClick={() => onOpen(hit)} title={`${hit.signature}\n${hitLocation(hit)}`} className="block w-full min-w-0 cursor-pointer border-0 bg-transparent px-3 py-2 text-left text-white hover:bg-white/[0.06]">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs font-medium">{hit.name}</span>
                  <span className="shrink-0 whitespace-nowrap rounded bg-white/10 px-1.5 text-[11px] text-subtle">{KIND_LABEL[hit.kind]}</span>
                </span>
                <span className="block truncate text-xs text-subtle">{hitLocation(hit)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
