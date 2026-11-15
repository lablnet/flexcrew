import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadCsv, downloadJson } from '@flexcrew/ui';
import { csvRow } from '../lib/csv.js';
import type { DatasetRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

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

/** Postgres-backed state and actions for Web DataHub (`/datahub`). */
export function useDataHub() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listDatasets(), [api]);
  const datasets = data ?? [];
  const [activeId, setActiveId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId && datasets[0]) setActiveId(datasets[0].id);
  }, [activeId, datasets]);

  const active = useMemo<DatasetRecord | null>(() => datasets.find((d) => d.id === activeId) ?? datasets[0] ?? null, [datasets, activeId]);

  const filteredRows = useMemo(() => {
    if (!active) return [];
    const q = query.trim().toLowerCase();
    if (!q) return active.rows;
    return active.rows.filter((row) => Object.values(row).some((v) => v.toLowerCase().includes(q)));
  }, [active, query]);

  const importFile = useCallback(async (file: File) => {
    setActionError(null);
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
      const created = await api.createDataset({
        name: file.name.replace(/\.(csv|json)$/i, ''),
        description: `Imported ${rows.length} rows`,
        columns,
        rows,
      });
      setData([created, ...datasets]);
      setActiveId(created.id);
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, datasets, setData]);

  const remove = useCallback(async (id: string) => {
    setActionError(null);
    try {
      await api.deleteDataset(id);
      const next = datasets.filter((d) => d.id !== id);
      setData(next);
      if (activeId === id) setActiveId(next[0]?.id ?? '');
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [activeId, api, datasets, setData]);

  const exportActiveCsv = useCallback(() => {
    if (!active) return;
    const header = csvRow(active.columns);
    const body = filteredRows.map((r) => csvRow(active.columns.map((c) => r[c] ?? '')));
    downloadCsv(`${active.name}.csv`, [header, ...body].join('\n'));
  }, [active, filteredRows]);

  const exportActiveJson = useCallback(() => {
    if (!active) return;
    downloadJson(`${active.name}.json`, filteredRows);
  }, [active, filteredRows]);

  return { datasets, active, filteredRows, loading, query, setQuery, error: actionError ?? error, setActiveId, importFile, remove, exportActiveCsv, exportActiveJson, reload };
}
