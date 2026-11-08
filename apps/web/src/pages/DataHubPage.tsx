import { useRef } from 'react';
import { Database, Download, Search, Trash2, Upload } from 'lucide-react';
import { EmptyState, InlineError, PageHeader } from '@flexcrew/ui';
import { TemplatesPanel } from '../components/datahub/TemplatesPanel.js';
import { ComparePanel } from '../components/datahub/ComparePanel.js';
import { StudioAiBar } from '../components/chat/StudioAiBar.js';
import { useDataHub } from '../hooks/useDataHub.js';

/** Web DataHub: dataset catalog, CSV/JSON import, searchable records table, and export. */
export function DataHubPage() {
  const hub = useDataHub();
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        icon={Database}
        title="DataHub"
        subtitle="Manage datasets, inspect records, and export CSV or JSON"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept=".csv,.json,application/json,text/csv" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void hub.importFile(f); e.target.value = ''; }} />
            <button type="button" onClick={() => fileRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on hover:bg-brand-hover">
              <Upload className="h-3.5 w-3.5" /> Import CSV / JSON
            </button>
            {hub.active && (
              <>
                <button type="button" onClick={hub.exportActiveCsv}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-subtle-light hover:text-white">
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button type="button" onClick={hub.exportActiveJson}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-subtle-light hover:text-white">
                  <Download className="h-3.5 w-3.5" /> JSON
                </button>
              </>
            )}
          </div>
        }
      />

      {hub.error && <div className="px-4 pt-3"><InlineError message={hub.error} /></div>}

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar p-2 md:flex">
          <p className="m-0 px-2 pb-1.5 pt-1 text-2xs font-medium uppercase tracking-wide text-subtle-dim">Datasets ({hub.datasets.length})</p>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {hub.datasets.map((ds) => (
              <div key={ds.id} className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs ${hub.active?.id === ds.id ? 'bg-white/10 text-white' : 'text-subtle hover:bg-white/[0.05] hover:text-white'}`}>
                <button type="button" onClick={() => hub.setActiveId(ds.id)} className="min-w-0 flex-1 cursor-pointer text-left border-0 bg-transparent p-0 text-inherit">
                  <span className="block truncate font-medium">{ds.name}</span>
                  <span className="block text-3xs text-subtle-dim">{ds.rows.length} rows · {ds.columns.length} cols</span>
                </button>
                <button type="button" aria-label={`Delete ${ds.name}`} onClick={() => hub.remove(ds.id)}
                  className="cursor-pointer border-0 bg-transparent p-1 text-subtle opacity-0 hover:text-red-300 group-hover:opacity-100">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4">
          <TemplatesPanel onDatasets={() => void hub.reload()} />
          {!hub.active ? (
            <EmptyState icon={Database} title="No datasets yet" hint="Import a CSV or JSON file to inspect and query it." />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="m-0 text-sm font-semibold text-white">{hub.active.name}</h2>
                  <p className="m-0 text-xs text-subtle">{hub.filteredRows.length} of {hub.active.rows.length} rows</p>
                </div>
                <label className="relative w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                  <input value={hub.query} onChange={(e) => hub.setQuery(e.target.value)} placeholder="Filter records..."
                    className="w-full rounded-lg border border-white/10 bg-surface-input py-1.5 pl-8 pr-2 text-xs text-white outline-none focus:border-brand" />
                </label>
              </div>

              <ComparePanel active={hub.active} others={hub.datasets.filter((d) => d.id !== hub.active!.id)} />

              <div className="mb-3 flex flex-wrap gap-2">
                {hub.active.columns.slice(0, 8).map((col) => {
                  const total = hub.active!.rows.length;
                  const nonEmpty = hub.active!.rows.filter((r) => (r[col] ?? '').trim().length > 0).length;
                  const unique = new Set(hub.active!.rows.map((r) => (r[col] ?? '').trim())).size;
                  const pct = total > 0 ? Math.round((nonEmpty / total) * 100) : 100;
                  return (
                    <span key={col} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-2xs text-subtle-light">
                      <span className="font-medium text-white">{col}</span>
                      <span>{pct}% filled</span>
                      <span className="text-subtle-dim">· {unique} unique</span>
                    </span>
                  );
                })}
              </div>

              <div className="min-h-[20rem] flex-1 overflow-auto rounded-2xl border border-white/10 bg-white/[0.02]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-surface-sidebar text-subtle">
                    <tr>
                      {hub.active.columns.map((col) => (
                        <th key={col} className="border-b border-white/10 px-3 py-2.5 font-medium">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-white">
                    {hub.filteredRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-white/[0.03]">
                        {hub.active!.columns.map((col) => (
                          <td key={col} className="max-w-xs truncate px-3 py-2" title={row[col]}>{row[col]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      {hub.active && (
        <StudioAiBar
          mode="datahub"
          onChanged={hub.reload}
          placeholder={`Ask DataHub AI about "${hub.active.name}" (e.g. 'Summarize patterns or anomalies')…`}
          systemPrompt="You are FlexCrew DataHub Analyst. Answer clearly using the provided dataset schema and sample rows."
          context={`Dataset id: ${hub.active.id}. Dataset: ${hub.active.name} (${hub.active.rows.length} rows). Columns: ${hub.active.columns.join(', ')}. Sample rows: ${JSON.stringify(hub.filteredRows.slice(0, 25))}`}
        />
      )}
    </div>
  );
}
