import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindFinanceWorkspace, clearFinanceWorkspace, withFinanceContext } from '../../../src/services/finance/context.js';
import { setMarketDataConfigResolver } from '../../../src/services/finance/markets/runtime.js';
import { FinanceAnalyzeTool } from '../../../src/tools/finance/analyze.js';
import { FinanceMarketTool } from '../../../src/tools/finance/market.js';
import { FinanceProposeEditTool } from '../../../src/tools/finance/proposeEdit.js';
import type { FinanceWorkspace } from '../../../src/types/finance.js';
import { fixtures } from './markets/fakeFetch.js';

const HOLDING_ID = '0b6f1c1e-5d7a-4c3b-9a2e-1f0d2c3b4a59';
const workspace: FinanceWorkspace = {
  id: 'ws_market', name: 'Portfolio', revision: 3, updatedAt: new Date().toISOString(), source: 'cash.csv',
  data: { currency: 'PKR', records: [{ sourceRow: 2, date: '2026-11-01', description: 'Client', category: 'Sales', type: 'income', amount: 100000 }], duplicateRows: [] },
  budgets: [], scenarios: [],
  holdings: [{ id: HOLDING_ID, symbol: 'AAPL', name: 'Apple', quantity: '2', currency: 'USD', costBasis: 60000 }],
};
const SESSION = 'finance-market-test';
const run = <T>(action: () => Promise<T>) => withFinanceContext(SESSION, action);
let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-market-tool-'));
  vi.stubEnv('FLEXCREW_HOME', home);
  bindFinanceWorkspace(SESSION, workspace);
  // The tool uses the global fetch through the runtime; answer from recorded fixtures.
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = url.includes('/quote') ? fixtures.twelveQuote : url.includes('/time_series') ? fixtures.twelveHistory : fixtures.frankfurterRates;
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  }));
});

afterEach(() => {
  setMarketDataConfigResolver(undefined);
  clearFinanceWorkspace(SESSION);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

const enable = () => setMarketDataConfigResolver(() => ({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'test-key' }));

describe('FinanceMarketTool', () => {
  it('explains that market data is off instead of returning numbers', async () => {
    const result = JSON.parse(await run(() => new FinanceMarketTool()._call({ operation: 'quote', symbols: ['AAPL'] })));
    expect(result.error.code).toBe('disabled');
    expect(result.instruction).toMatch(/Do not estimate/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('values the bound saved holdings in the workspace currency with sources', async () => {
    enable();
    const result = JSON.parse(await run(() => new FinanceMarketTool()._call({ operation: 'portfolio' })));
    expect(result.workspace).toMatchObject({ id: 'ws_market', revision: 3, currency: 'PKR' });
    expect(result.valuation.holdings[0]).toMatchObject({ symbol: 'AAPL', marketValue: 71116, fxRate: '276.99', priceAsOf: '2026-11-25' });
    expect(result.valuation.totals.valuedHoldings).toBe(1);
    expect(result.sourceNote).toMatch(/as-of date/);
  });

  it('returns quotes, recent history, risk, rates and conversions', async () => {
    enable();
    const tool = new FinanceMarketTool();
    const quote = JSON.parse(await run(() => tool._call({ operation: 'quote', symbols: ['aapl'] })));
    expect(quote.results[0].quote.price).toBe('355.57999');
    const history = JSON.parse(await run(() => tool._call({ operation: 'history', symbol: 'AAPL', days: 3, limit: 2 })));
    expect(history).toMatchObject({ totalBars: 3, offset: 1 });
    expect(history.bars.map((bar: { date: string }) => bar.date)).toEqual(['2026-11-24', '2026-11-25']);
    const risk = JSON.parse(await run(() => tool._call({ operation: 'risk', symbol: 'AAPL', days: 3 })));
    expect(risk.metrics).toMatchObject({ observations: 3, annualizedVolatilityPercent: null });
    const fx = JSON.parse(await run(() => tool._call({ operation: 'fx', base: 'USD', quote: 'PKR' })));
    expect(fx.rate.rate).toBe('276.99');
    const converted = JSON.parse(await run(() => tool._call({ operation: 'convert', base: 'USD', quote: 'PKR', amount: 10000 })));
    expect(converted.converted).toBe(2769900);
  });

  it('measures the bound saved holdings as a portfolio over time', async () => {
    enable();
    const result = JSON.parse(await run(() => new FinanceMarketTool()._call({ operation: 'portfolio_risk', days: 3 })));
    expect(result.workspace).toMatchObject({ id: 'ws_market', currency: 'PKR' });
    expect(result.risk).toMatchObject({ baseCurrency: 'PKR', observations: 3, holdings: [{ symbol: 'AAPL', weightPercent: 100 }] });
    expect(result.risk.valueHistory).toHaveLength(3);
  });

  it('returns company details and says what the plan does not include', async () => {
    enable();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const body = url.includes('/profile') ? { name: 'Apple Inc.', sector: 'Technology' } : { code: 403, status: 'error', message: 'Upgrade your plan' };
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    }));
    const result = JSON.parse(await run(() => new FinanceMarketTool()._call({ operation: 'fundamentals', symbol: 'AAPL' })));
    expect(result.fundamentals).toMatchObject({ name: 'Apple Inc.', sector: 'Technology' });
    expect(result.fundamentals.unavailable).toEqual(['Key statistics is not included in your plan.', 'Earnings history is not included in your plan.']);
  });

  it('turns bad input into a readable error', async () => {
    enable();
    const tool = new FinanceMarketTool();
    // In a multi-symbol quote the bad symbol is reported on its own, next to the good ones.
    const quotes = JSON.parse(await run(() => tool._call({ operation: 'quote', symbols: ['AAPL;rm', 'AAPL'] })));
    expect(quotes.results.map((value: { error?: { code: string } }) => value.error?.code ?? 'ok')).toEqual(['invalid_input', 'ok']);
    const history = JSON.parse(await run(() => tool._call({ operation: 'history', symbol: '../etc' })));
    expect(history.error.code).toBe('invalid_input');
    const convert = JSON.parse(await run(() => tool._call({ operation: 'convert', base: 'USD', quote: 'PKR' })));
    expect(convert.error.message).toMatch(/amount/);
  });
});

describe('holdings in the other Finance tools', () => {
  it('lists saved holdings with their ids', async () => {
    const result = JSON.parse(await run(() => new FinanceAnalyzeTool()._call({ operation: 'holdings' })));
    expect(result.result).toMatchObject({ totalHoldings: 1, holdings: [{ id: HOLDING_ID, symbol: 'AAPL' }] });
  });

  it('proposes holding changes with the previous holding and validates them', async () => {
    const tool = new FinanceProposeEditTool();
    const update = JSON.parse(await run(() => tool._call({ type: 'update_holding', description: 'Bought 1 more', holdingId: HOLDING_ID, holding: { symbol: 'aapl', name: 'Apple', quantity: '3', currency: 'USD', costBasis: 95000 } })));
    expect(update.proposal).toMatchObject({
      type: 'update_holding', holdingId: HOLDING_ID, revision: 3,
      previousHolding: { symbol: 'AAPL', quantity: '2', costBasis: 60000 },
      holding: { symbol: 'AAPL', quantity: '3', costBasis: 95000 },
    });
    const add = JSON.parse(await run(() => tool._call({ type: 'add_holding', description: 'Add VOO', holding: { symbol: 'VOO', quantity: '0.5', currency: 'USD' } })));
    expect(add.proposal.holding).toEqual({ symbol: 'VOO', name: '', quantity: '0.5', currency: 'USD' });
    await expect(run(() => tool._call({ type: 'add_holding', description: 'Duplicate', holding: { symbol: 'AAPL', quantity: '1', currency: 'USD' } }))).rejects.toThrow(/already a holding/);
    await expect(run(() => tool._call({ type: 'remove_holding', description: 'Remove', holdingId: 'missing' }))).rejects.toThrow(/does not exist/);
    await expect(run(() => tool._call({ type: 'update_holding', description: 'No id', holding: { symbol: 'AAPL', quantity: '1', currency: 'USD' } }))).rejects.toThrow(/holdingId/);
  });
});
