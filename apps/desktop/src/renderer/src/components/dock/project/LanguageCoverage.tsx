import type { CoverageRow } from '../../../lib/codeIndexView.js';

/** One bar per language: how many files it has and whether it was read completely or with the simpler parser. */
export function LanguageCoverage({ rows }: { rows: CoverageRow[] }) {
  if (!rows.length) return null;
  return (
    <section aria-label="Languages" className="space-y-1.5">
      <h4 className="m-0 text-xs font-medium text-subtle">Languages</h4>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map(row => (
          <li key={row.id} className="grid grid-cols-[minmax(2.5rem,5rem)_minmax(2rem,1fr)_3rem_2.75rem] items-center gap-2 text-xs" title={`${row.name}: ${row.files.toLocaleString()} files, ${row.symbols.toLocaleString()} symbols`}>
            <span className="min-w-0 truncate">{row.name}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className={`h-full rounded-full ${row.quality === 'full' ? 'bg-indigo-400' : 'bg-amber-400/80'}`} style={{ width: `${Math.max(2, Math.round(row.share * 100))}%` }} />
            </div>
            <span className="truncate text-right tabular-nums text-subtle">{row.files.toLocaleString()}</span>
            <span className={`truncate text-center ${row.quality === 'full' ? 'text-emerald-300' : 'text-amber-300'}`} title={row.qualityHint}>{row.qualityLabel}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
