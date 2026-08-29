import type { PortfolioRisk } from '@flexcrew/core/types/financeMarkets.js';
import { formatFinanceMoney } from '../components/finance/styles.js';
import { formatPercent } from './financePortfolioView.js';

/**
 * Display rules for the Portfolio tab's risk panel. Pure, so the component only binds markup.
 */

export interface PortfolioRiskView {
  period: string;
  headline: Array<{ label: string; value: string }>;
  holdings: Array<{ symbol: string; weight: string; periodReturn: string; volatility: string }>;
  correlation: { symbols: string[]; rows: Array<{ symbol: string; cells: string[] }> } | null;
  chart: { path: string; width: number; height: number; startLabel: string; endLabel: string } | null;
  excluded: string[];
  notes: string[];
}

const CHART_WIDTH = 320;
const CHART_HEIGHT = 64;

/** An SVG polyline path for a series, scaled into the box; empty for fewer than two points. */
export function sparklinePath(values: number[], width = CHART_WIDTH, height = CHART_HEIGHT): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function portfolioRiskView(risk: PortfolioRisk): PortfolioRiskView {
  const first = risk.valueHistory[0];
  const last = risk.valueHistory.at(-1);
  const money = (value: number) => formatFinanceMoney(risk.baseCurrency, value);
  const fall = `${formatPercent(risk.maxDrawdownPercent)}${risk.drawdownPeak && risk.drawdownTrough ? ` (${risk.drawdownPeak} to ${risk.drawdownTrough})` : ''}`;
  return {
    period: `${risk.from} to ${risk.to}, ${risk.observations} trading days`,
    headline: [
      { label: 'Return over the period', value: formatPercent(risk.periodReturnPercent, true) },
      { label: 'Volatility (annualized)', value: formatPercent(risk.annualizedVolatilityPercent) },
      { label: 'Largest fall', value: fall },
    ],
    holdings: risk.holdings.map((entry) => ({
      symbol: entry.symbol,
      weight: formatPercent(entry.weightPercent),
      periodReturn: formatPercent(entry.periodReturnPercent, true),
      volatility: formatPercent(entry.annualizedVolatilityPercent),
    })),
    // A one-holding "matrix" says nothing, so the table appears only for two or more.
    correlation: risk.correlations.symbols.length > 1
      ? {
          symbols: risk.correlations.symbols,
          rows: risk.correlations.symbols.map((symbol, row) => ({ symbol, cells: risk.correlations.matrix[row].map((value) => (value === null ? '–' : value.toFixed(2))) })),
        }
      : null,
    chart: first && last
      ? { path: sparklinePath(risk.valueHistory.map((point) => point.value)), width: CHART_WIDTH, height: CHART_HEIGHT, startLabel: `${first.date}: ${money(first.value)}`, endLabel: `${last.date}: ${money(last.value)}` }
      : null,
    excluded: risk.excluded.map((entry) => `${entry.symbol}: ${entry.reason}`),
    notes: risk.notes,
  };
}
