import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadCsv } from '@flexcrew/ui';
import type { HoldingRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

/** Postgres-backed holdings + server-proxied Frankfurter FX conversion for Web Finance (`/finance`). */
export function useFinance() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listHoldings(), [api]);
  const holdings = data ?? [];
  const [baseCurrency, setBaseCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [fxRates, setFxRates] = useState<Record<string, number>>({ USD: 1, EUR: 0.92, GBP: 0.79 });
  const [fxDate, setFxDate] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.getFxRates(baseCurrency)
      .then((res) => {
        if (!active) return;
        setFxRates(res.rates);
        setFxDate(res.date);
      })
      .catch(() => { /* keep fallback rates */ });
    return () => { active = false; };
  }, [api, baseCurrency]);

  const toBase = useCallback((amount: number, currency: string) => {
    if (currency === baseCurrency) return amount;
    const rate = fxRates[currency];
    return rate ? amount / rate : amount;
  }, [baseCurrency, fxRates]);

  const rows = useMemo(() => {
    return holdings.map((h) => {
      const valueBase = toBase(h.shares * h.price, h.currency);
      const costBase = toBase(h.shares * h.avgCost, h.currency);
      const gainBase = valueBase - costBase;
      const gainPct = costBase > 0 ? (gainBase / costBase) * 100 : 0;
      return { ...h, valueBase, costBase, gainBase, gainPct };
    });
  }, [holdings, toBase]);

  const totals = useMemo(() => {
    const value = rows.reduce((sum, r) => sum + r.valueBase, 0);
    const cost = rows.reduce((sum, r) => sum + r.costBase, 0);
    const gain = value - cost;
    const gainPct = cost > 0 ? (gain / cost) * 100 : 0;
    return { value, cost, gain, gainPct };
  }, [rows]);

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
    const lines = ['Symbol,Shares,AvgCost,Price,Currency'];
    for (const h of holdings) lines.push(`${h.symbol},${h.shares},${h.avgCost},${h.price},${h.currency}`);
    downloadCsv('portfolio-holdings.csv', lines.join('\n'));
  }, [holdings]);

  return { rows, totals, loading, error: actionError ?? error, baseCurrency, setBaseCurrency, fxDate, addHolding, removeHolding, refreshPrices, exportCsv, reload };
}
