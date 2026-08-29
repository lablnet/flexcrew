import { z } from 'zod';
import { CoreTool } from '../base.js';
import { financeContext } from '../../services/finance/context.js';
import { workspaceHoldings } from '../../services/finance/edits.js';
import { convertMinorUnits, parseDecimal } from '../../services/finance/markets/decimal.js';
import { MarketDataError } from '../../services/finance/markets/errors.js';
import { computeRiskMetrics } from '../../services/finance/markets/risk.js';
import { getMarketDataService } from '../../services/finance/markets/runtime.js';
import { MAX_HISTORY_DAYS, MAX_SYMBOLS_PER_REQUEST } from '../../services/finance/markets/service.js';
import type { PortfolioRisk } from '../../types/financeMarkets.js';
import { measurePortfolioRisk, valueHoldings } from '../../services/finance/markets/valuation.js';

const schema = z.object({
  operation: z.enum(['portfolio', 'portfolio_risk', 'quote', 'history', 'risk', 'fundamentals', 'fx', 'convert']),
  symbols: z.array(z.string().max(24)).min(1).max(MAX_SYMBOLS_PER_REQUEST).optional().describe('Ticker symbols for quote'),
  symbol: z.string().max(24).optional().describe('One ticker symbol for history / risk / fundamentals'),
  days: z.number().int().min(2).max(MAX_HISTORY_DAYS).optional().describe('Trading days of history (default 100)'),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional().describe('History bars to return (default 30, newest last)'),
  base: z.string().max(3).optional().describe('Currency to convert from (fx / convert)'),
  quote: z.string().max(3).optional().describe('Currency to convert to (fx / convert)'),
  date: z.string().optional().describe('YYYY-MM-DD for a historical rate; omit for the latest'),
  amount: z.number().int().optional().describe('Integer minor units to convert (100 = 1.00)'),
});

/** Largest correlation table sent to the model; bigger portfolios keep their largest holdings. */
const MAX_CORRELATION_SYMBOLS = 12;

/** Keep the model's input small: a 200-holding table would be 40,000 numbers. */
function limitCorrelations(risk: PortfolioRisk): PortfolioRisk & { correlationNote?: string } {
  const { symbols, matrix } = risk.correlations;
  if (symbols.length <= MAX_CORRELATION_SYMBOLS) return risk;
  const weight = new Map(risk.holdings.map((entry) => [entry.symbol, entry.weightPercent ?? 0]));
  const keep = symbols.map((symbol, index) => ({ symbol, index })).sort((a, b) => (weight.get(b.symbol) ?? 0) - (weight.get(a.symbol) ?? 0)).slice(0, MAX_CORRELATION_SYMBOLS);
  return {
    ...risk,
    correlations: { symbols: keep.map((entry) => entry.symbol), matrix: keep.map((row) => keep.map((column) => matrix[row.index][column.index])) },
    correlationNote: `Correlations are shown for the ${MAX_CORRELATION_SYMBOLS} largest holdings only.`,
  };
}

const SOURCE_NOTE = 'Cite the provider, the as-of date of each price and the date of each exchange rate. Prices may be end-of-day and are not live trading quotes.';

/**
 * Read-only market data for Finance answers: portfolio valuation of the bound saved
 * holdings, quotes, daily history, historical risk, exchange rates and conversions.
 * Requests go only to the providers the user configured, and only after they turned
 * market data on; failures are returned as readable reasons rather than invented numbers.
 */
export class FinanceMarketTool extends CoreTool<typeof schema> {
  name = 'finance_market';
  description =
    'Live market data for Finance (read-only). Operations: portfolio (value the saved workspace holdings at the latest prices, converted into the workspace currency), portfolio_risk (what the current holdings would have done over the last ~100 trading days: portfolio return, volatility, largest fall, correlations between holdings and value over time), quote (latest price for up to 20 symbols), history (daily closes for one symbol), risk (historical return, annualized volatility and maximum drawdown for one symbol), fundamentals (company profile, key statistics and recent earnings for one symbol, as far as the user plan includes them), fx (exchange rate base→quote, optionally for a date), convert (integer minor units from base to quote). Money is integer minor units; prices and rates are exact decimal strings. Only works when the user has turned on market data in Settings; never invent a price or rate when it returns an error.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    try {
      return JSON.stringify({ operation: input.operation, ...(await this.run(input)), sourceNote: SOURCE_NOTE });
    } catch (error) {
      if (!(error instanceof MarketDataError)) throw error;
      // A clear refusal lets the model tell the user what to change instead of guessing numbers.
      return JSON.stringify({ operation: input.operation, error: { code: error.code, message: error.message }, instruction: 'Explain this to the user. Do not estimate or invent market figures.' });
    }
  }

  private async run(input: z.infer<typeof schema>): Promise<Record<string, unknown>> {
    const service = getMarketDataService();
    switch (input.operation) {
      case 'portfolio': {
        const workspace = financeContext();
        const holdings = workspaceHoldings(workspace);
        if (!holdings.length) return { holdings: [], message: 'This saved workspace has no holdings. The user can add them in the Portfolio tab, or you can propose add_holding.' };
        return {
          workspace: { id: workspace.id, revision: workspace.revision, name: workspace.name, currency: workspace.data.currency },
          units: 'integer minor units (100 = 1.00)',
          valuation: await valueHoldings(service, holdings, workspace.data.currency),
        };
      }
      case 'portfolio_risk': {
        const workspace = financeContext();
        const holdings = workspaceHoldings(workspace);
        if (!holdings.length) return { message: 'This saved workspace has no holdings to measure.' };
        return {
          workspace: { id: workspace.id, revision: workspace.revision, name: workspace.name, currency: workspace.data.currency },
          units: 'valueHistory in integer minor units (100 = 1.00); percentages are plain numbers',
          risk: limitCorrelations(await measurePortfolioRisk(service, holdings, workspace.data.currency, input.days)),
          formulas: { dayValue: 'Σ today’s quantity × that day’s close × today’s rate', correlation: 'Pearson correlation of daily returns' },
        };
      }
      case 'quote':
        if (!input.symbols?.length) throw new MarketDataError('invalid_input', 'Supply symbols for a quote.');
        return { results: await service.quotes(input.symbols) };
      case 'history': {
        const history = await service.history(this.requireSymbol(input.symbol), input.days ?? 100);
        const limit = input.limit ?? 30;
        // Default to the most recent bars; the full series can be paged with offset.
        const offset = input.offset ?? Math.max(0, history.bars.length - limit);
        return { symbol: history.symbol, currency: history.currency ?? null, provider: history.provider, fetchedAt: history.fetchedAt, totalBars: history.bars.length, offset, bars: history.bars.slice(offset, offset + limit) };
      }
      case 'risk': {
        const history = await service.history(this.requireSymbol(input.symbol), input.days ?? 100);
        return { metrics: computeRiskMetrics(history), formulas: { dailyReturn: 'close / previous close - 1', annualizedVolatility: 'sample standard deviation of daily returns × √252', maxDrawdown: 'largest fall from a running peak close' } };
      }
      case 'fundamentals':
        return { fundamentals: await service.fundamentals(this.requireSymbol(input.symbol)), note: 'Figures are as reported by the provider. Parts listed in unavailable are not in the user plan; do not fill them in.' };
      case 'fx':
        return { rate: await service.fxRate(this.requireCurrency(input.base, 'base'), this.requireCurrency(input.quote, 'quote'), input.date) };
      case 'convert': {
        if (input.amount === undefined) throw new MarketDataError('invalid_input', 'Supply amount in integer minor units.');
        const rate = await service.fxRate(this.requireCurrency(input.base, 'base'), this.requireCurrency(input.quote, 'quote'), input.date);
        return { amount: input.amount, converted: convertMinorUnits(input.amount, parseDecimal(rate.rate, { maxScale: 10 })), rate, formula: 'converted = amount × rate, rounded half away from zero to minor units' };
      }
    }
  }

  private requireSymbol(value?: string): string {
    if (!value) throw new MarketDataError('invalid_input', 'Supply a symbol.');
    return value;
  }

  private requireCurrency(value: string | undefined, label: string): string {
    if (!value) throw new MarketDataError('invalid_input', `Supply the ${label} currency.`);
    return value;
  }
}
