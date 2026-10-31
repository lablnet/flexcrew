import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadCsv } from '@flexcrew/ui';

export interface Holding {
  id: string;
  symbol: string;
  shares: number;
  avgCost: number;
  price: number;
  currency: string;
}

const STORAGE_KEY = 'flexcrew.web.finance.holdings.v1';

const DEFAULT_HOLDINGS: Holding[] = [
  { id: 'h-1', symbol: 'AAPL', shares: 15, avgCost: 185, price: 228, currency: 'USD' },
  { id: 'h-2', symbol: 'MSFT', shares: 8, avgCost: 390, price: 432, currency: 'USD' },
  { id: 'h-3', symbol: 'ASML', shares: 3, avgCost: 780, price: 820, currency: 'EUR' },
];

function loadHoldings(): Holding[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Holding[]) : DEFAULT_HOLDINGS;
  } catch {
    return DEFAULT_HOLDINGS;
  }
}

/** State, live Frankfurter FX conversion, and portfolio valuation for Web Finance (`/finance`). */
export function useFinance() {
  const [holdings, setHoldings] = useState<Holding[]>(loadHoldings);
  const [baseCurrency, setBaseCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [fxRates, setFxRates] = useState<Record<string, number>>({ USD: 1, EUR: 0.92, GBP: 0.79 });
  const [fxDate, setFxDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`https://api.frankfurter.app/latest?from=${baseCurrency}`)
      .then((res) => res.ok ? res.json() : null)
      .then((data: { date?: string; rates?: Record<string, number> } | null) => {
        if (!active || !data?.rates) return;
        setFxRates({ ...data.rates, [baseCurrency]: 1 });
        setFxDate(data.date ?? null);
      })
      .catch(() => { /* fallback rates stay active */ });
    return () => { active = false; };
  }, [baseCurrency]);

  const persist = useCallback((next: Holding[]) => {
    setHoldings(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);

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

  const addHolding = useCallback((input: Omit<Holding, 'id'>) => {
    persist([...holdings, { ...input, id: crypto.randomUUID(), symbol: input.symbol.trim().toUpperCase() }]);
  }, [holdings, persist]);

  const removeHolding = useCallback((id: string) => {
    persist(holdings.filter((h) => h.id !== id));
  }, [holdings, persist]);

  const exportCsv = useCallback(() => {
    const lines = ['Symbol,Shares,AvgCost,Price,Currency'];
    for (const h of holdings) lines.push(`${h.symbol},${h.shares},${h.avgCost},${h.price},${h.currency}`);
    downloadCsv('portfolio-holdings.csv', lines.join('\n'));
  }, [holdings]);

  return { rows, totals, baseCurrency, setBaseCurrency, fxDate, addHolding, removeHolding, exportCsv };
}
