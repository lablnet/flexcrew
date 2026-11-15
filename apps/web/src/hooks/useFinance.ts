import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadCsv } from '@flexcrew/ui';
import type { HoldingRecord } from '../lib/types.js';
import { csvRow } from '../lib/csv.js';
import { computePortfolio } from '../lib/portfolioTotals.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

/** Postgres-backed holdings + server-proxied Frankfurter FX conversion for Web Finance (`/finance`). */
export function useFinance() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listHoldings(), [api]);
  const holdings = data ?? [];
  const [baseCurrency, setBaseCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  /** Null until the server answered: nothing is converted with a guessed rate. */
  const [fxRates, setFxRates] = useState<Record<string, number> | null>(null);
  const [fxDate, setFxDate] = useState<string | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setFxRates(null);
    setFxDate(null);
    setFxError(null);
    api.getFxRates(baseCurrency)
      .then((res) => {
        if (!active) return;
        setFxRates(res.rates);
        setFxDate(res.date);
      })
      .catch((e) => { if (active) setFxError(errorMessage(e)); });
    return () => { active = false; };
  }, [api, baseCurrency]);

  const portfolio = useMemo(() => computePortfolio(holdings, baseCurrency, fxRates), [holdings, baseCurrency, fxRates]);
  const { totals, notConverted } = portfolio;

  /** Every holding, with null values where it could not be converted. */
  const rows = useMemo(() => portfolio.rows.map((r) => ({ ...r.holding, valueBase: r.valueBase, costBase: r.costBase, gainBase: r.gainBase, gainPct: r.gainPct })), [portfolio]);
  /** Only holdings that are part of the totals. */
  const convertedRows = useMemo(() => rows.flatMap((r) => (r.valueBase === null || r.gainBase === null || r.gainPct === null ? [] : [{ ...r, valueBase: r.valueBase, gainBase: r.gainBase, gainPct: r.gainPct }])), [rows]);

  const addHolding = useCallback(async (input: Pick<HoldingRecord, 'symbol' | 'shares' | 'avgCost' | 'price' | 'currency'>) => {
    setActionError(null);
    try {
      const created = await api.createHolding(input);
      setData([...holdings, created].sort((a, b) => a.symbol.localeCompare(b.symbol)));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, holdings, setData]);

  const removeHolding = useCallback(async (id: string) => {
    setActionError(null);
    try {
      await api.deleteHolding(id);
      setData(holdings.filter((h) => h.id !== id));
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, holdings, setData]);

  /** Sets prices to the latest close where the market-data source knows the symbol. Returns symbols it could not find. */
  const refreshPrices = useCallback(async (): Promise<string[]> => {
    setActionError(null);
    try {
      const result = await api.refreshPrices();
      setData(result.holdings);
      return result.missing;
    } catch (e) { setActionError(errorMessage(e)); return []; }
  }, [api, setData]);

  const exportCsv = useCallback(() => {
    const lines = [csvRow(['Symbol', 'Shares', 'AvgCost', 'Price', 'Currency'])];
    for (const h of holdings) lines.push(csvRow([h.symbol, h.shares, h.avgCost, h.price, h.currency]));
    downloadCsv('portfolio-holdings.csv', lines.join('\n'));
  }, [holdings]);

  return { rows, convertedRows, notConverted, fxError, totals, loading, error: actionError ?? error, baseCurrency, setBaseCurrency, fxDate, addHolding, removeHolding, refreshPrices, exportCsv, reload };
}
