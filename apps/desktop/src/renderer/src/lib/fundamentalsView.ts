import type { CompanyFundamentals } from '@flexcrew/core/types/financeMarkets.js';
import { formatPercent } from './financePortfolioView.js';

/** Display rules for a holding's company details. Pure, so the component only binds markup. */
export interface FundamentalsView {
  title: string;
  subtitle: string;
  description: string | null;
  facts: Array<{ label: string; value: string }>;
  earnings: Array<{ date: string; reported: string; estimated: string; surprise: string }>;
  unavailable: string[];
  source: string;
}

/** Large amounts as "5.17 trillion", "226.0 billion" so the size is readable at a glance. */
export function compactAmount(value: number, currency: string | null): string {
  const units: Array<[number, string]> = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  const unit = units.find(([size]) => Math.abs(value) >= size);
  const text = unit ? `${(value / unit[0]).toFixed(unit[0] === 1e12 ? 2 : 1)} ${unit[1]}` : value.toLocaleString();
  return currency ? `${text} ${currency}` : text;
}

export function fundamentalsView(details: CompanyFundamentals): FundamentalsView {
  const facts: FundamentalsView['facts'] = [];
  const add = (label: string, value: string | null) => {
    if (value) facts.push({ label, value });
  };
  add('Market value', details.marketCapitalization === null ? null : compactAmount(details.marketCapitalization, details.currency));
  add('Price / earnings', details.peRatio === null ? null : details.peRatio.toFixed(2));
  add('Earnings per share (12 months)', details.epsTtm);
  add('Dividend yield', details.dividendYieldPercent === null ? null : formatPercent(details.dividendYieldPercent));
  add('Profit margin', details.profitMarginPercent === null ? null : formatPercent(details.profitMarginPercent));
  add('52-week range', details.week52Low && details.week52High ? `${details.week52Low} to ${details.week52High}` : null);
  return {
    title: details.name ?? details.symbol,
    subtitle: [details.sector, details.industry].filter(Boolean).join(' · '),
    description: details.description,
    facts,
    earnings: details.earnings.slice(0, 4).map((report) => ({
      date: report.date,
      reported: report.reportedEps ?? '–',
      estimated: report.estimatedEps ?? '–',
      surprise: formatPercent(report.surprisePercent, true),
    })),
    unavailable: details.unavailable,
    source: `${details.provider === 'alphavantage' ? 'Alpha Vantage' : details.provider === 'twelvedata' ? 'Twelve Data' : details.provider}, as reported`,
  };
}
