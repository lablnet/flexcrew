import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CashImport, MixedCashImport } from '@flexcrew/core/services/finance/analysis.js';
import { mapFinanceImportRows, suggestFinanceMapping } from '@flexcrew/core/services/finance/mappedImport.js';
import type { FinanceImportPreview, FinanceMapping } from '@flexcrew/core/types/finance.js';
import { needsMarketSettings } from '../lib/financePortfolioView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { dispatchAppCommand } from '../lib/appCommands.js';

/**
 * Column mapping for a transaction import. Rows in several currencies are allowed: they are
 * converted in the host to the chosen workspace currency at each day's published rate.
 */
export function useFinanceImportMapping(preview: FinanceImportPreview, onImport: (data: CashImport, source: string) => void) {
  const [sheet, setSheetIndex] = useState(0);
  const table = preview.tables[sheet];
  const [mapping, setMapping] = useState<FinanceMapping>(() => suggestFinanceMapping(table.headers));
  const [workspaceCurrency, setWorkspaceCurrency] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState('');
  const [errorNeedsSettings, setErrorNeedsSettings] = useState(false);
  // Bumped whenever the mapping changes or the dialog closes, so a conversion that finishes
  // afterwards is ignored instead of importing a file the user cancelled or remapped.
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);

  const validation = useMemo((): { data: MixedCashImport | null; error: string } => {
    try {
      return { data: mapFinanceImportRows(table, mapping), error: '' };
    } catch (failure) {
      return { data: null, error: (failure as Error).message };
    }
  }, [table, mapping]);

  const currencies = validation.data?.currencies ?? [];
  const mixed = currencies.length > 1;
  // Default to the currency most rows use; the user can pick another.
  const base = workspaceCurrency && currencies.includes(workspaceCurrency) ? workspaceCurrency : currencies[0] ?? mapping.defaultCurrency;

  const setSheet = useCallback((index: number) => {
    generation.current++;
    setSheetIndex(index);
    setMapping(suggestFinanceMapping(preview.tables[index].headers));
  }, [preview]);

  const setField = useCallback(<K extends keyof FinanceMapping>(field: K, value: FinanceMapping[K]) => {
    generation.current++;
    setMapping((current) => ({ ...current, [field]: value }));
  }, []);

  const chooseWorkspaceCurrency = useCallback((currency: string) => {
    generation.current++;
    setWorkspaceCurrency(currency);
  }, []);

  const source = `${preview.source} · ${table.sheet}`;

  const useMapped = useCallback(async () => {
    const data = validation.data;
    if (!data) return;
    setError('');
    setErrorNeedsSettings(false);
    if (!mixed) {
      onImport({ currency: data.currencies[0], records: data.records.map(({ currency: _currency, ...record }) => record), duplicateRows: data.duplicateRows }, source);
      return;
    }
    const token = ++generation.current;
    setConverting(true);
    try {
      const outcome = await window.agentApi.convertFinanceImport({ data, currency: base });
      if (token !== generation.current) return;
      if (outcome.ok) onImport(outcome.value, source);
      else {
        setError(outcome.message);
        setErrorNeedsSettings(needsMarketSettings(outcome.code));
      }
    } catch (failure) {
      if (token === generation.current) setError(ipcErrorMessage(failure, 'The currencies could not be converted.'));
    } finally {
      if (token === generation.current) setConverting(false);
    }
  }, [validation.data, mixed, base, onImport, source]);

  const counts = validation.data
    ? `${validation.data.records.length} valid transactions · ${currencies.join(', ')} · ${validation.data.duplicateRows.length} possible duplicates`
    : '';

  return {
    sheet,
    table,
    mapping,
    setSheet,
    setField,
    validationError: validation.error,
    counts,
    mixed,
    currencies,
    workspaceCurrency: base,
    setWorkspaceCurrency: chooseWorkspaceCurrency,
    convertNote: mixed ? `Rows in ${currencies.filter((value) => value !== base).join(', ')} will be converted to ${base} at the published rate for each transaction's date (Frankfurter). The original amounts are kept with each transaction.` : '',
    converting,
    error,
    errorNeedsSettings,
    openMarketSettings: () => dispatchAppCommand({ type: 'open-settings', section: 'markets' }),
    canUse: !!validation.data && !converting,
    useMapped,
  };
}
