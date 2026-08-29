import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FinanceHolding } from '@flexcrew/core/types/finance.js';
import type { MarketDataErrorCode, PortfolioValuation, RiskMetrics } from '@flexcrew/core/types/financeMarkets.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { holdingLineView, portfolioSummary, type HoldingLineView } from '../lib/financePortfolioView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export interface MarketFailure {
  code: MarketDataErrorCode;
  message: string;
}

export type RiskState = { loading: true } | { loading: false; metrics: RiskMetrics } | { loading: false; error: string };

/** Trading days of history used for risk figures: about five months, within free plan limits. */
const RISK_DAYS = 100;

/**
 * Live valuation of the draft's holdings for the Portfolio tab. Loads (from the host cache when
 * possible) when the tab is shown and whenever the holdings change; Refresh asks for fresh prices.
 * A newer request always wins, so a slow answer never replaces a fresher one, and an error never
 * leaves figures for different holdings on screen.
 */
export function usePortfolioValuation(holdings: FinanceHolding[], currency: string, visible: boolean) {
  const [valuation, setValuation] = useState<PortfolioValuation | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<MarketFailure | null>(null);
  const [risk, setRisk] = useState<Record<string, RiskState>>({});
  const generation = useRef(0);
  // Stable identity for "the same holdings", so an unrelated draft edit does not refetch.
  const key = useMemo(() => JSON.stringify([currency, holdings]), [currency, holdings]);
  const latest = useRef({ holdings, currency });
  latest.current = { holdings, currency };

  const load = useCallback(async (fresh: boolean) => {
    const token = ++generation.current;
    const request = latest.current;
    // Risk figures belong to the prices they were loaded with; drop them with every new valuation.
    setRisk({});
    if (!request.holdings.length) {
      setValuation(null);
      setFailure(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const outcome = await window.agentApi.valueFinancePortfolio({ holdings: request.holdings, currency: request.currency, refresh: fresh });
      if (token !== generation.current) return;
      setValuation(outcome.ok ? outcome.value : null);
      setFailure(outcome.ok ? null : { code: outcome.code, message: outcome.message });
    } catch (error) {
      if (token !== generation.current) return;
      setValuation(null);
      setFailure({ code: 'unavailable', message: ipcErrorMessage(error, 'Could not value the portfolio.') });
    } finally {
      if (token === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) void load(false);
  }, [visible, key, load]);

  const refresh = useCallback(() => load(true), [load]);

  const loadRisk = useCallback(async (symbol: string) => {
    const token = generation.current;
    setRisk((current) => ({ ...current, [symbol]: { loading: true } }));
    let next: RiskState;
    try {
      const outcome = await window.agentApi.getFinanceMarketRisk({ symbol, days: RISK_DAYS });
      next = outcome.ok ? { loading: false, metrics: outcome.value } : { loading: false, error: outcome.message };
    } catch (error) {
      next = { loading: false, error: ipcErrorMessage(error, 'Could not load price history.') };
    }
    // A valuation started meanwhile cleared risk; do not bring back figures from before it.
    if (token === generation.current) setRisk((current) => ({ ...current, [symbol]: next }));
  }, []);

  const openMarketSettings = useCallback(() => dispatchAppCommand({ type: 'open-settings', section: 'markets' }), []);
  const summary = useMemo(() => (valuation ? portfolioSummary(valuation) : null), [valuation]);
  const lines = useMemo(() => new Map(valuation?.holdings.map((line) => [line.holdingId, line]) ?? []), [valuation]);
  /** Display model for one holding row, with or without a valuation. */
  const lineView = useCallback((holding: FinanceHolding): HoldingLineView => holdingLineView(holding, lines.get(holding.id), currency), [lines, currency]);

  return { valuation, summary, notes: valuation?.notes ?? [], lineView, loading, failure, risk, refresh, loadRisk, openMarketSettings };
}
