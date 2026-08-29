import { useCallback, useMemo, useState } from 'react';
import { mapHoldingsImport, suggestHoldingsMapping, type HoldingsMapping, type MappedHoldings } from '@flexcrew/core/services/finance/holdingsImport.js';
import type { FinanceImportPreview } from '@flexcrew/core/types/finance.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import type { FinanceDraftEdits } from './useFinanceWorkspace.js';

export type HoldingsImportMode = 'update' | 'replace';

const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

/** Statement columns the user maps; symbol and quantity are required. */
export const HOLDINGS_IMPORT_FIELDS: ReadonlyArray<{ key: Exclude<keyof HoldingsMapping, 'defaultCurrency'>; label: string; required: boolean }> = [
  { key: 'symbol', label: 'Symbol', required: true },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'costBasis', label: 'Total cost', required: false },
  { key: 'currency', label: 'Currency', required: false },
  { key: 'name', label: 'Name', required: false },
];

/**
 * Import positions from a brokerage statement into the draft's holdings. The file is picked and
 * parsed by the host (formulas are never evaluated); mapping and validation come from core.
 */
export function useHoldingsImport(edits?: Pick<FinanceDraftEdits, 'importHoldings'>) {
  const [preview, setPreview] = useState<FinanceImportPreview | null>(null);
  const [sheet, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<HoldingsMapping | null>(null);
  const [mode, setMode] = useState<HoldingsImportMode>('update');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const table = preview?.tables[sheet] ?? null;

  const choose = useCallback(async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const next = await window.agentApi.pickFinanceImport();
      if (!next) return;
      setPreview(next);
      setSheetIndex(0);
      setMapping(suggestHoldingsMapping(next.tables[0]?.headers ?? []));
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'Could not read that file.'));
    } finally {
      setBusy(false);
    }
  }, []);

  const setSheet = useCallback((index: number) => {
    if (!preview?.tables[index]) return;
    setError('');
    setSheetIndex(index);
    setMapping(suggestHoldingsMapping(preview.tables[index].headers));
  }, [preview]);

  const setColumn = useCallback((key: Exclude<keyof HoldingsMapping, 'defaultCurrency'>, column: number) => {
    setError('');
    setMapping((current) => (current ? { ...current, [key]: column } : current));
  }, []);

  const setDefaultCurrency = useCallback((currency: string) => {
    setError('');
    setMapping((current) => (current ? { ...current, defaultCurrency: currency } : current));
  }, []);

  const result = useMemo((): { mapped: MappedHoldings | null; error: string } => {
    if (!table || !mapping) return { mapped: null, error: '' };
    try {
      return { mapped: mapHoldingsImport(table, mapping), error: '' };
    } catch (failure) {
      return { mapped: null, error: (failure as Error).message };
    }
  }, [table, mapping]);

  const cancel = useCallback(() => {
    setPreview(null);
    setMapping(null);
  }, []);

  const apply = useCallback(() => {
    if (!result.mapped || !edits) return;
    try {
      edits.importHoldings(result.mapped.holdings, mode);
      setNotice(`${count(result.mapped.holdings.length, 'position')} from the statement ${mode === 'replace' ? 'now replace your holdings' : 'applied to your holdings'} in the draft. Save the workspace to keep them.`);
      cancel();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, [result.mapped, edits, mode, cancel]);

  return {
    open: !!preview,
    busy,
    error: error || result.error,
    notice,
    source: preview?.source ?? '',
    sheets: preview?.tables.map((value) => value.sheet) ?? [],
    sheet,
    headers: table?.headers ?? [],
    sampleRows: table?.rows.slice(0, 5) ?? [],
    mapping,
    mode,
    summary: result.mapped
      ? `${count(result.mapped.holdings.length, 'position')}${result.mapped.merged.length ? `, lots added together for ${result.mapped.merged.join(', ')}` : ''}${result.mapped.skipped.length ? `, ${count(result.mapped.skipped.length, 'row')} skipped` : ''}.`
      : '',
    skipped: result.mapped?.skipped.slice(0, 5).map((entry) => `Row ${entry.row}: ${entry.reason}`) ?? [],
    canApply: !!result.mapped && !!edits,
    choose,
    setSheet,
    setColumn,
    setDefaultCurrency,
    setMode,
    cancel,
    apply,
  };
}
