import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FinanceHolding } from '@flexcrew/core/types/finance.js';
import type { PortfolioRisk } from '@flexcrew/core/types/financeMarkets.js';
import { needsMarketSettings } from '../lib/financePortfolioView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { portfolioRiskView } from '../lib/portfolioRiskView.js';
import type { MarketFailure } from './usePortfolioValuation.js';

/**
 * Portfolio-level risk for the Portfolio tab, loaded only when the user asks (it needs one
 * history request per holding). Changing the holdings clears an earlier answer, and a newer
 * request always wins over a slower one.
 */
export function usePortfolioRisk(holdings: FinanceHolding[], currency: string) {
  const [risk, setRisk] = useState<PortfolioRisk | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<MarketFailure | null>(null);
  const generation = useRef(0);
  const key = useMemo(() => JSON.stringify([currency, holdings]), [currency, holdings]);
  const latest = useRef({ holdings, currency });
  latest.current = { holdings, currency };

  // Figures for different holdings must never stay on screen.
  useEffect(() => {
    generation.current++;
    setRisk(null);
    setFailure(null);
    setLoading(false);
  }, [key]);

  const measure = useCallback(async () => {
    const token = ++generation.current;
    setLoading(true);
    setFailure(null);
    try {
      const outcome = await window.agentApi.getFinancePortfolioRisk(latest.current);
      if (token !== generation.current) return;
      setRisk(outcome.ok ? outcome.value : null);
      setFailure(outcome.ok ? null : { code: outcome.code, message: outcome.message });
    } catch (error) {
      if (token !== generation.current) return;
      setRisk(null);
      setFailure({ code: 'unavailable', message: ipcErrorMessage(error, 'Could not measure the portfolio.') });
    } finally {
      if (token === generation.current) setLoading(false);
    }
  }, []);

  return {
    view: useMemo(() => (risk ? portfolioRiskView(risk) : null), [risk]),
    loading,
    failure,
    canMeasure: holdings.length > 0 && !loading,
    failureNeedsSettings: !!failure && needsMarketSettings(failure.code),
    measure,
  };
}
