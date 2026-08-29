import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PortfolioValuation } from '@flexcrew/core/types/financeMarkets.js';
import {
  formatPercent, formatPrice, formatSignedMoney, gainTone, holdingLineView, holdingNote, needsMarketSettings, portfolioSummary, riskSummary, summaryTiles,
} from '../src/renderer/src/lib/financePortfolioView.js';
import { latestFinanceEvidence, proposalView } from '../src/renderer/src/lib/financePresentation.js';
import { marketKeyStatus, MARKET_PROVIDER_OPTIONS } from '../src/renderer/src/lib/marketSettingsView.js';

const valuation = (fields: Partial<PortfolioValuation['totals']> = {}, priceAsOf: Array<string | null> = ['2026-11-25']): PortfolioValuation => ({
  baseCurrency: 'USD',
  valuedAt: '2026-11-26T00:00:00.000Z',
  priceProvider: 'Twelve Data',
  fxProvider: 'Frankfurter',
  notes: [],
  holdings: priceAsOf.map((date, index) => ({
    holdingId: `h${index}`, symbol: `S${index}`, name: '', quantity: '1', currency: 'USD', price: date ? '1' : null, priceAsOf: date,
    priceProvider: date ? 'twelvedata' : null, marketValue: null, costBasis: null, unrealizedGain: null, unrealizedGainPercent: null,
    fxRate: null, fxDate: null, baseValue: null, weightPercent: null, issue: date ? null : 'No price',
  })),
  totals: { marketValue: 123456, costBasis: 100000, unrealizedGain: 23456, valuedHoldings: 1, unvaluedHoldings: 0, holdingsWithoutCost: 0, ...fields },
});

test('portfolio summary shows value, cost, gain and where prices came from', () => {
  const summary = portfolioSummary(valuation());
  assert.match(summary.marketValue, /1,234\.56/);
  assert.match(summary.unrealizedGain, /^\+.*234\.56/);
  assert.equal(summary.gainTone, 'up');
  assert.equal(summary.coverage, '1 holding valued');
  assert.equal(summary.source, 'Prices: Twelve Data, as of 2026-11-25 · Exchange rates: Frankfurter');
});

test('portfolio summary never shows a zero cost or gain when no cost is known', () => {
  const summary = portfolioSummary(valuation({ costBasis: 0, unrealizedGain: 0, holdingsWithoutCost: 1 }));
  assert.equal(summary.costBasis, '–');
  assert.equal(summary.unrealizedGain, '–');
  assert.equal(summary.gainTone, 'flat');
});

test('portfolio summary reports partial coverage and a range of price dates', () => {
  const summary = portfolioSummary(valuation({ valuedHoldings: 2, unvaluedHoldings: 1 }, ['2026-11-24', '2026-11-25', null]));
  assert.equal(summary.coverage, '2 of 3 holdings valued');
  assert.match(summary.source, /as of 2026-11-24 to 2026-11-25/);
});

test('signed money, percentages and tones', () => {
  // The currency symbol depends on the machine's locale ("$" or "US$"), so only the sign and digits are checked.
  assert.match(formatSignedMoney('USD', -400), /^−\D*4\.00$/);
  assert.match(formatSignedMoney('USD', 0), /^[^+−]\D*0\.00$/);
  assert.equal(formatPercent(12.5, true), '+12.50%');
  assert.equal(formatPercent(-3, true), '−3.00%');
  assert.equal(formatPercent(null), '–');
  assert.equal(gainTone(-1), 'down');
  assert.equal(gainTone(null), 'flat');
  assert.equal(holdingNote({ name: 'Apple', acquiredOn: '2026-01-02' }), 'Apple · bought 2026-01-02');
  assert.equal(holdingNote({ name: '' }), '');
});

test('settings problems offer a way to Settings; temporary ones do not', () => {
  assert.equal(needsMarketSettings('disabled'), true);
  assert.equal(needsMarketSettings('invalid_key'), true);
  assert.equal(needsMarketSettings('rate_limited'), false);
});

test('risk summary lines', () => {
  const lines = riskSummary({
    symbol: 'AAPL', provider: 'twelvedata', fetchedAt: '', from: '2026-07-01', to: '2026-11-25', observations: 100,
    periodReturnPercent: 8.2, annualizedVolatilityPercent: null, maxDrawdownPercent: 12, drawdownPeak: '2026-08-01', drawdownTrough: '2026-09-01', notes: [],
  });
  assert.deepEqual(lines, [
    '2026-07-01 to 2026-11-25 (100 daily prices)',
    'Return over the period: +8.20%',
    'Volatility (annualized): –',
    'Largest fall: 12.00% (2026-08-01 to 2026-09-01)',
  ]);
});

test('market settings copy', () => {
  assert.deepEqual(MARKET_PROVIDER_OPTIONS.map((option) => option.value), ['none', 'twelvedata', 'alphavantage']);
  assert.equal(marketKeyStatus('none', 'twelvedata', true), 'No key needed.');
  assert.match(marketKeyStatus('twelvedata', 'twelvedata', true), /saved securely/);
  assert.match(marketKeyStatus('alphavantage', 'twelvedata', true), /Paste your API key/);
});

test('agent portfolio evidence and holding proposals open the Portfolio tab', () => {
  const content = JSON.stringify({ operation: 'portfolio', workspace: { id: 'ws', revision: 2 }, valuation: {} });
  const evidence = latestFinanceEvidence([{ role: 'tool', content } as never], 'ws', 2);
  assert.equal(evidence?.tab, 'portfolio');
  const draft = { name: 'B', source: 's', data: { currency: 'USD', records: [], duplicateRows: [] }, budgets: [], scenarios: [] };
  const view = proposalView({ id: 'p', type: 'add_holding', description: '', status: 'pending', createdAt: '', holding: { symbol: 'AAPL', name: '', quantity: '1', currency: 'USD' } }, draft);
  assert.deepEqual(view, { tab: 'portfolio', month: null });
});

test('holding rows show value, gain, weight and the cited rate, or only what is known', () => {
  const holding = { id: 'h', symbol: 'AAPL', name: 'Apple', quantity: '2', currency: 'USD', costBasis: 60000 };
  const valued = holdingLineView(holding, {
    holdingId: 'h', symbol: 'AAPL', name: 'Apple', quantity: '2', currency: 'USD', price: '355.57999', priceAsOf: '2026-11-25', priceProvider: 'twelvedata',
    marketValue: 71116, costBasis: 60000, unrealizedGain: 11116, unrealizedGainPercent: 18.53, fxRate: '276.99', fxDate: '2026-11-26', baseValue: 19698431, weightPercent: 100, issue: null,
  }, 'PKR');
  assert.match(valued.detail, /^2 units · .*355\.57999 on 2026-11-25$/);
  assert.equal(valued.gain?.tone, 'up');
  assert.match(valued.gain?.text ?? '', /\+18\.53%/);
  assert.equal(valued.weight, '100.00% of portfolio');
  assert.equal(valued.fx, '1 USD = 276.99 PKR (2026-11-26)');
  const unvalued = holdingLineView(holding, undefined, 'PKR');
  assert.deepEqual([unvalued.value, unvalued.gain, unvalued.weight, unvalued.fx, unvalued.issue], ['–', null, null, null, null]);
  assert.equal(unvalued.detail, '2 units');
  assert.match(formatPrice('USD', '0.00001234'), /0\.00001234/);
  assert.deepEqual(summaryTiles(portfolioSummary(valuation())).map((tile) => tile.label), ['Value', 'Cost', 'Gain or loss']);
});

test('portfolio risk view: headline, holdings, correlation table and chart', async () => {
  const { portfolioRiskView, sparklinePath } = await import('../src/renderer/src/lib/portfolioRiskView.js');
  const view = portfolioRiskView({
    baseCurrency: 'USD', from: '2026-01-01', to: '2026-01-04', observations: 4, periodReturnPercent: 17.14, annualizedVolatilityPercent: null,
    maxDrawdownPercent: 1.35, drawdownPeak: '2026-01-02', drawdownTrough: '2026-01-03',
    holdings: [{ symbol: 'A', weightPercent: 26.83, periodReturnPercent: 10, annualizedVolatilityPercent: null }, { symbol: 'B', weightPercent: 73.17, periodReturnPercent: 20, annualizedVolatilityPercent: null }],
    excluded: [{ symbol: 'X', reason: 'No history.' }], correlations: { symbols: ['A', 'B'], matrix: [[1, -0.25], [-0.25, 1]] },
    valueHistory: [{ date: '2026-01-01', value: 7000 }, { date: '2026-01-04', value: 8200 }], priceProvider: 'Twelve Data', fxProvider: 'Frankfurter', notes: ['n'],
  });
  assert.equal(view.period, '2026-01-01 to 2026-01-04, 4 trading days');
  assert.deepEqual(view.headline.map((item) => item.value), ['+17.14%', '–', '1.35% (2026-01-02 to 2026-01-03)']);
  assert.deepEqual(view.correlation?.rows[0].cells, ['1.00', '-0.25']);
  assert.deepEqual(view.excluded, ['X: No history.']);
  assert.match(view.chart?.endLabel ?? '', /^2026-01-04: .*82\.00$/);
  assert.equal(sparklinePath([1, 2], 10, 10), 'M0.0,10.0 L10.0,0.0');
  assert.equal(sparklinePath([5]), '');
});

test('company details view: facts present, plan gaps listed, large numbers readable', async () => {
  const { compactAmount, fundamentalsView } = await import('../src/renderer/src/lib/fundamentalsView.js');
  const view = fundamentalsView({
    symbol: 'AAPL', provider: 'twelvedata', fetchedAt: '', name: 'Apple Inc.', sector: 'Technology', industry: 'Consumer Electronics', currency: 'USD',
    description: 'Makes phones.', marketCapitalization: 5167353130238, peRatio: 39.59688, epsTtm: '8.98', dividendYieldPercent: null, profitMarginPercent: 27.6,
    week52High: '360.83', week52Low: '243.42', earnings: [{ date: '2026-11-02', reportedEps: '2.1', estimatedEps: '1.98', surprisePercent: 6.06 }],
    unavailable: ['Earnings history is not included in your plan.'],
  });
  assert.equal(view.subtitle, 'Technology · Consumer Electronics');
  assert.deepEqual(view.facts.map((fact) => fact.label), ['Market value', 'Price / earnings', 'Earnings per share (12 months)', 'Profit margin', '52-week range']);
  assert.equal(view.facts[0].value, '5.17 trillion USD');
  assert.equal(view.earnings[0].surprise, '+6.06%');
  assert.equal(view.source, 'Twelve Data, as reported');
  assert.equal(compactAmount(226_000_000_000, null), '226.0 billion');
});
