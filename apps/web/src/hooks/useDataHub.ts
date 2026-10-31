import { useCallback, useMemo, useState } from 'react';
import { downloadCsv, downloadJson } from '@flexcrew/ui';

export interface WebDataset {
  id: string;
  name: string;
  description: string;
  columns: string[];
  rows: Array<Record<string, string>>;
  updatedAt: string;
}

const STORAGE_KEY = 'flexcrew.web.datahub.v1';

const SAMPLE_DATASET: WebDataset = {
  id: 'sample-models',
  name: 'LLM Pricing Reference',
  description: 'Sample dataset — import any CSV or JSON file to create your own.',
  columns: ['Provider', 'Model', 'Context', 'Tier'],
  rows: [
    { Provider: 'OpenAI', Model: 'gpt-4o', Context: '128K', Tier: 'Flagship' },
    { Provider: 'Anthropic', Model: 'claude-sonnet-4', Context: '200K', Tier: 'Flagship' },
    { Provider: 'Google', Model: 'gemini-2.5-pro', Context: '1M', Tier: 'Flagship' },
  ],
  updatedAt: new Date().toISOString(),
};

function loadDatasets(): WebDataset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WebDataset[];
      if (parsed.length > 0) return parsed;
    }
  } catch { /* ignore */ }
  return [SAMPLE_DATASET];
}

export function parseCsvRecords(text: string): { columns: string[]; rows: Array<Record<string, string>> } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { columns: [], rows: [] };
  const columns = lines[0].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  const rows = lines.slice(1).map((line) => {
    const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    const record: Record<string, string> = {};
    columns.forEach((col, i) => { record[col] = vals[i] ?? ''; });
    return record;
  });
  return { columns, rows };
}

/** State and actions for Web DataHub (`/datahub`). */
export function useDataHub() {
  const [datasets, setDatasets] = useState<WebDataset[]>(loadDatasets);
  const [activeId, setActiveId] = useState<string>(() => datasets[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const persist = useCallback((next: WebDataset[]) => {
    setDatasets(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);

  const active = useMemo(() => datasets.find((d) => d.id === activeId) ?? datasets[0] ?? null, [datasets, activeId]);

  const filteredRows = useMemo(() => {
    if (!active) return [];
    const q = query.trim().toLowerCase();
    if (!q) return active.rows;
    return active.rows.filter((row) => Object.values(row).some((v) => v.toLowerCase().includes(q)));
  }, [active, query]);

  const importFile = useCallback(async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      let columns: string[] = [];
      let rows: Array<Record<string, string>> = [];
      if (file.name.endsWith('.json')) {
        const raw = JSON.parse(text) as unknown;
        if (!Array.isArray(raw)) throw new Error('JSON dataset must be an array of objects.');
        const colSet = new Set<string>();
        rows = raw.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object').map((r) => {
          const rec: Record<string, string> = {};
          for (const [k, v] of Object.entries(r)) { colSet.add(k); rec[k] = String(v ?? ''); }
          return rec;
        });
        columns = [...colSet];
      } else {
        ({ columns, rows } = parseCsvRecords(text));
      }
      if (columns.length === 0) throw new Error('No columns found in file.');
      const entry: WebDataset = {
        id: crypto.randomUUID(),
        name: file.name.replace(/\.(csv|json)$/i, ''),
        description: `Imported ${rows.length} rows`,
        columns,
        rows,
        updatedAt: new Date().toISOString(),
      };
      persist([entry, ...datasets]);
      setActiveId(entry.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [datasets, persist]);

  const remove = useCallback((id: string) => {
    const next = datasets.filter((d) => d.id !== id);
    persist(next);
    if (activeId === id) setActiveId(next[0]?.id ?? '');
  }, [activeId, datasets, persist]);

  const exportActiveCsv = useCallback(() => {
    if (!active) return;
    const header = active.columns.join(',');
    const body = filteredRows.map((r) => active.columns.map((c) => `"${(r[c] ?? '').replace(/"/g, '""')}"`).join(','));
    downloadCsv(`${active.name}.csv`, [header, ...body].join('\n'));
  }, [active, filteredRows]);

  const exportActiveJson = useCallback(() => {
    if (!active) return;
    downloadJson(`${active.name}.json`, filteredRows);
  }, [active, filteredRows]);

  return { datasets, active, filteredRows, query, setQuery, error, setActiveId, importFile, remove, exportActiveCsv, exportActiveJson };
}
