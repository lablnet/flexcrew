import type { HoldingValuation, MarketDataErrorCode, PortfolioValuation, RiskMetrics } from '@flexcrew/core/types/financeMarkets.js';
import type { FinanceHolding, FinanceHoldingInput } from '@flexcrew/core/types/finance.js';
import { formatFinanceMoney } from '../components/finance/styles.js';

/**
 * Display rules for the Finance Portfolio tab. Pure functions so the components only bind
 * text to markup. Money arrives as integer minor units; prices and rates as decimal strings.
 */

export type GainTone = 'up' | 'down' | 'flat';

export function gainTone(value: number | null): GainTone {
  if (!value) return 'flat';
  return value > 0 ? 'up' : 'down';
}

/** Signed money, for example "+$12.30" or "−$4.00". */
export function formatSignedMoney(currency: string, value: number): string {
  const text = formatFinanceMoney(currency, Math.abs(value));
  if (value > 0) return `+${text}`;
  return value < 0 ? `−${text}` : text;
}

export function formatPercent(value: number | null, signed = false): string {
  if (value === null) return '–';
  const text = `${Math.abs(value).toFixed(2)}%`;
  if (!signed || value === 0) return value < 0 ? `−${text}` : text;
  return value > 0 ? `+${text}` : `−${text}`;
}

/** A decimal price in its currency, with up to 8 decimals so small crypto prices are not shown as zero. */
export function formatPrice(currency: string, price: string | null): string {
  if (price === null) return '–';
  // Display only: the exact decimal string stays the source of every calculation.
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 8 }).format(Number(price));
}

export interface PortfolioSummary {
  marketValue: string;
  costBasis: string;
  unrealizedGain: string;
  gainTone: GainTone;
  coverage: string;
  source: string;
}

/** The headline figures of a valuation, in the workspace currency. */
export function portfolioSummary(valuation: PortfolioValuation): PortfolioSummary {
  const { totals, baseCurrency } = valuation;
  const total = totals.valuedHoldings + totals.unvaluedHoldings;
  const priced = valuation.holdings.map((line) => line.priceAsOf).filter((date): date is string => !!date).sort();
  const asOf = priced.length ? (priced[0] === priced.at(-1) ? priced[0] : `${priced[0]} to ${priced.at(-1)}`) : null;
  const hasCost = totals.valuedHoldings > totals.holdingsWithoutCost;
  return {
    marketValue: formatFinanceMoney(baseCurrency, totals.marketValue),
    // Without any known cost there is no cost or gain to show, rather than a misleading zero.
    costBasis: hasCost ? formatFinanceMoney(baseCurrency, totals.costBasis) : '–',
    unrealizedGain: hasCost ? formatSignedMoney(baseCurrency, totals.unrealizedGain) : '–',
    gainTone: hasCost ? gainTone(totals.unrealizedGain) : 'flat',
    coverage: totals.unvaluedHoldings ? `${totals.valuedHoldings} of ${total} holdings valued` : `${total} ${total === 1 ? 'holding' : 'holdings'} valued`,
    source: [
      valuation.priceProvider ? `Prices: ${valuation.priceProvider}${asOf ? `, as of ${asOf}` : ''}` : null,
      `Exchange rates: ${valuation.fxProvider}`,
    ].filter(Boolean).join(' · '),
  };
}

/** The optional name and purchase date of a holding as one line, or '' when neither is set. */
export function holdingNote(holding: Pick<FinanceHoldingInput, 'name' | 'acquiredOn'>): string {
  return [holding.name, holding.acquiredOn && `bought ${holding.acquiredOn}`].filter(Boolean).join(' · ');
}

export interface SummaryTile {
  label: string;
  value: string;
  tone: GainTone;
}

/** The three headline tiles of the Portfolio tab. */
export function summaryTiles(summary: PortfolioSummary): SummaryTile[] {
  return [
    { label: 'Value', value: summary.marketValue, tone: 'flat' },
    { label: 'Cost', value: summary.costBasis, tone: 'flat' },
    { label: 'Gain or loss', value: summary.unrealizedGain, tone: summary.gainTone },
  ];
}

/** Everything one holding row shows; null fields are not rendered. */
export interface HoldingLineView {
  title: string;
  name: string;
  detail: string;
  value: string;
  gain: { text: string; tone: GainTone } | null;
  weight: string | null;
  fx: string | null;
  issue: string | null;
}

/** Display model for one holding, valued (`line`) or not yet valued. */
export function holdingLineView(holding: FinanceHolding, line: HoldingValuation | undefined, baseCurrency: string): HoldingLineView {
  const priced = line?.price ? ` · ${formatPrice(holding.currency, line.price)}${line.priceAsOf ? ` on ${line.priceAsOf}` : ''}` : '';
  return {
    title: holding.symbol,
    name: holding.name,
    detail: `${holding.quantity} units${priced}`,
    value: line && line.baseValue !== null ? formatFinanceMoney(baseCurrency, line.baseValue) : '–',
    gain: line && line.unrealizedGain !== null
      ? { text: `${formatSignedMoney(holding.currency, line.unrealizedGain)} (${formatPercent(line.unrealizedGainPercent, true)})`, tone: gainTone(line.unrealizedGain) }
      : null,
    weight: line && line.weightPercent !== null ? `${formatPercent(line.weightPercent)} of portfolio` : null,
    fx: line && line.currency !== baseCurrency && line.fxRate ? `1 ${line.currency} = ${line.fxRate} ${baseCurrency} (${line.fxDate})` : null,
    issue: line?.issue ?? null,
  };
}

/** Errors the user fixes in Settings → Market data, so the tab offers a button to go there. */
export function needsMarketSettings(code: MarketDataErrorCode): boolean {
  return code === 'disabled' || code === 'not_configured' || code === 'invalid_key';
}

/** Short lines describing historical risk for one holding. */
export function riskSummary(metrics: RiskMetrics): string[] {
  return [
    `${metrics.from} to ${metrics.to} (${metrics.observations} daily prices)`,
    `Return over the period: ${formatPercent(metrics.periodReturnPercent, true)}`,
    `Volatility (annualized): ${formatPercent(metrics.annualizedVolatilityPercent)}`,
    `Largest fall: ${formatPercent(metrics.maxDrawdownPercent)}${metrics.drawdownPeak && metrics.drawdownTrough ? ` (${metrics.drawdownPeak} to ${metrics.drawdownTrough})` : ''}`,
  ];
}
