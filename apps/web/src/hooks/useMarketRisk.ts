import { useCallback, useState } from 'react';
import { portfolioRisk, type PortfolioRisk } from '../lib/portfolioRisk.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

const MAX_HOLDINGS = 20;

/** Loads daily prices for each holding and computes risk from them. Nothing is loaded until asked. */
export function useMarketRisk() {
  const api = useApi();
  const [risk, setRisk] = useState<PortfolioRisk | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyse = useCallback(async (positions: ReadonlyArray<{ symbol: string; valueBase: number }>) => {
    setBusy(true); setError(null);
    try {
      const picked = [...positions].sort((a, b) => b.valueBase - a.valueBase).slice(0, MAX_HOLDINGS);
      const inputs = await Promise.all(picked.map(async (p) => ({ symbol: p.symbol, weightValue: p.valueBase, candles: (await api.financeHistory(p.symbol).catch(() => ({ candles: [] }))).candles })));
      const result = portfolioRisk(inputs);
      setRisk(result);
      if (!result) setError('Not enough price history to measure risk for these holdings.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, [api]);

  return { risk, busy, error, analyse };
}
