import type { CompanyFundamentals, FxRate, MarketDataErrorCode, MarketQuote, PriceHistory } from '../../../types/financeMarkets.js';
import type { MarketDataCache } from './cache.js';
import { isPermanentMarketFailure, MarketDataError } from './errors.js';
import type { FxProvider, PriceProvider } from './ports.js';
import { normalizeCurrency, normalizePastDate, normalizeSymbol } from './symbols.js';

/** How long cached answers are reused before asking the provider again. */
export interface MarketCacheTtl {
  quoteMs: number;
  historyMs: number;
  latestFxMs: number;
  datedFxMs: number;
  failureMs: number;
  fundamentalsMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DEFAULT_MARKET_CACHE_TTL: MarketCacheTtl = {
  quoteMs: HOUR / 2,
  historyMs: 12 * HOUR,
  latestFxMs: HOUR,
  // A published rate for a past date does not change.
  datedFxMs: 30 * 24 * HOUR,
  failureMs: 6 * HOUR,
  // Company facts change slowly, and fundamentals cost several credits a call.
  fundamentalsMs: 24 * HOUR,
};

/**
 * A user-initiated refresh still reuses answers younger than this, so pressing Refresh
 * repeatedly cannot spend a free plan's daily allowance.
 */
export const FRESH_QUOTE_MAX_AGE_MS = MINUTE;

/**
 * Longest one batch of lookups waits in total for per-minute slots before reporting the limit.
 * About one minute, so a refresh never hangs; later refreshes continue from the cache.
 */
export const DEFAULT_MAX_PACING_WAIT_MS = 70_000;

export const MAX_HISTORY_DAYS = 400;
/** Cap for one agent quote request; portfolio valuation is not limited by it. */
export const MAX_SYMBOLS_PER_REQUEST = 20;

export interface MarketDataServiceOptions {
  /** Absent when the user has not chosen a price provider; rates still work. */
  prices?: PriceProvider;
  fx: FxProvider;
  cache: MarketDataCache;
  /**
   * Separates cached price answers per API key (a hash, never the key), so replacing a key or
   * upgrading a plan is not answered from failures remembered for the old one.
   */
  cacheScope?: string;
  now?: () => Date;
  ttl?: Partial<MarketCacheTtl>;
  /** Injected so tests do not wait in real time. */
  sleep?: (ms: number) => Promise<void>;
  /** Total wait allowed per batch (see DEFAULT_MAX_PACING_WAIT_MS). */
  maxPacingWaitMs?: number;
}

/** Wait time still allowed for the current batch of lookups. */
export interface PacingBudget {
  remainingMs: number;
}

export interface LookupOptions {
  /** Reuse a cached answer only when younger than this (a user asked for fresh data). */
  maxAgeMs?: number;
  /** Shared by the lookups of one batch; a single lookup gets its own. */
  pacing?: PacingBudget;
}

export type QuoteResult = { symbol: string; quote: MarketQuote } | { symbol: string; error: { code: MarketDataErrorCode; message: string } };

/** Codes after which the remaining symbols of the same request would fail the same way. */
const STOPPING_CODES: ReadonlySet<MarketDataErrorCode> = new Set(['invalid_key', 'rate_limited', 'not_configured']);

/**
 * Read-only market lookups shared by the Finance agent tool and the desktop host.
 * Validates every input, reuses cached answers, shares one request between callers asking
 * for the same thing at the same time, and paces live requests to the provider's
 * per-minute allowance.
 */
export class MarketDataService {
  private readonly ttl: MarketCacheTtl;
  private readonly now: () => Date;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly inflight = new Map<string, Promise<unknown>>();
  /** Start times of recent live price requests, oldest first. */
  private readonly recentPriceRequests: number[] = [];

  constructor(private readonly options: MarketDataServiceOptions) {
    this.ttl = { ...DEFAULT_MARKET_CACHE_TTL, ...options.ttl };
    this.now = options.now ?? (() => new Date());
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** Name of the configured price provider, or null when prices are not set up. */
  get priceProviderLabel(): string | null {
    return this.options.prices?.label ?? null;
  }

  get fxProviderLabel(): string {
    return this.options.fx.label;
  }

  async quote(symbolInput: string, options: LookupOptions = {}): Promise<MarketQuote> {
    const prices = this.requirePrices();
    const symbol = normalizeSymbol(symbolInput);
    const budget = options.pacing ?? this.newBudget();
    return this.cached(this.priceKey('quote', symbol), Math.min(this.ttl.quoteMs, options.maxAgeMs ?? Infinity), () =>
      this.paced(prices, budget, () => prices.quote(symbol)));
  }

  /**
   * Quotes for any number of symbols, one result per symbol. Requests run one after another
   * at the provider's pace; a failure for one symbol does not hide the rest. Callers that
   * take requests from the model cap the count (MAX_SYMBOLS_PER_REQUEST).
   */
  async quotes(symbols: string[], options: LookupOptions = {}): Promise<QuoteResult[]> {
    const unique = [...new Set(symbols.map((value) => value.trim().toUpperCase()))];
    const results: QuoteResult[] = [];
    const batch: LookupOptions = { ...options, pacing: options.pacing ?? this.newBudget() };
    for (const symbol of unique) {
      try {
        results.push({ symbol, quote: await this.quote(symbol, batch) });
      } catch (error) {
        if (!(error instanceof MarketDataError)) throw error;
        results.push({ symbol, error: { code: error.code, message: error.message } });
        if (STOPPING_CODES.has(error.code)) {
          for (const rest of unique.slice(results.length)) results.push({ symbol: rest, error: { code: error.code, message: error.message } });
          break;
        }
      }
    }
    return results;
  }

  async history(symbolInput: string, days: number, options: LookupOptions = {}): Promise<PriceHistory> {
    const prices = this.requirePrices();
    const symbol = normalizeSymbol(symbolInput);
    if (!Number.isSafeInteger(days) || days < 2 || days > MAX_HISTORY_DAYS) {
      throw new MarketDataError('invalid_input', `Ask for between 2 and ${MAX_HISTORY_DAYS} days of history.`);
    }
    const budget = options.pacing ?? this.newBudget();
    return this.cached(this.priceKey('history', `${symbol}:${days}`), this.ttl.historyMs, () =>
      this.paced(prices, budget, () => prices.dailyHistory(symbol, days)));
  }

  /** Company facts and recent earnings, as far as the provider and plan include them. */
  async fundamentals(symbolInput: string): Promise<CompanyFundamentals> {
    const prices = this.requirePrices();
    const symbol = normalizeSymbol(symbolInput);
    if (!prices.fundamentals) throw new MarketDataError('not_configured', `${prices.label} does not provide company details.`);
    const lookup = prices.fundamentals.bind(prices);
    return this.cached(this.priceKey('fundamentals', symbol), this.ttl.fundamentalsMs, () => this.paced(prices, this.newBudget(), () => lookup(symbol), prices.fundamentalsRequests ?? 1));
  }

  /**
   * Published daily rates between two past dates, oldest first. A range that has fully passed
   * does not change, so it is cached like a dated rate.
   */
  async fxSeries(baseInput: string, quoteInput: string, fromInput: string, toInput: string): Promise<FxRate[]> {
    const base = normalizeCurrency(baseInput);
    const quote = normalizeCurrency(quoteInput);
    const today = this.now().toISOString().slice(0, 10);
    const from = normalizePastDate(fromInput, today);
    const to = normalizePastDate(toInput, today);
    if (from > to) throw new MarketDataError('invalid_input', 'The start date must not be after the end date.');
    const fx = this.options.fx;
    if (!fx.rateSeries) throw new MarketDataError('not_configured', `${fx.label} does not provide rate history.`);
    const series = fx.rateSeries.bind(fx);
    const ttl = to < today ? this.ttl.datedFxMs : this.ttl.latestFxMs;
    return this.cached(`fx-series:${fx.id}:${base}:${quote}:${from}:${to}`, ttl, () => series(base, quote, from, to));
  }

  /** Units of `quote` per one `base`, for `date` or the latest published rate. */
  async fxRate(baseInput: string, quoteInput: string, dateInput?: string, options: LookupOptions = {}): Promise<FxRate> {
    const base = normalizeCurrency(baseInput);
    const quote = normalizeCurrency(quoteInput);
    const date = dateInput ? normalizePastDate(dateInput, this.now().toISOString().slice(0, 10)) : undefined;
    const fx = this.options.fx;
    const ttl = date ? this.ttl.datedFxMs : Math.min(this.ttl.latestFxMs, options.maxAgeMs ?? Infinity);
    return this.cached(`fx:${fx.id}:${base}:${quote}:${date ?? 'latest'}`, ttl, () => fx.rate(base, quote, date));
  }

  /** A wait budget shared by several lookups made for one answer (see DEFAULT_MAX_PACING_WAIT_MS). */
  newBudget(): PacingBudget {
    return { remainingMs: this.options.maxPacingWaitMs ?? DEFAULT_MAX_PACING_WAIT_MS };
  }

  private priceKey(kind: string, detail: string): string {
    return `${kind}:${this.options.prices!.id}:${this.options.cacheScope ?? ''}:${detail}`;
  }

  private requirePrices(): PriceProvider {
    if (!this.options.prices) {
      throw new MarketDataError('not_configured', 'No price provider is set up. Choose one and add its API key in Settings → Market data.');
    }
    return this.options.prices;
  }

  /**
   * Wait for a free per-minute slot before a live request. When the batch has used up its wait
   * budget (a large portfolio on a free plan), report the limit instead; answers already
   * fetched stay cached, so the next refresh continues where this one stopped.
   */
  private async paced<T>(prices: PriceProvider, budget: PacingBudget, request: () => Promise<T>, requests = 1): Promise<T> {
    const limit = prices.requestsPerMinute;
    if (limit) {
      // A lookup that makes several provider requests (company details) needs that many free slots.
      const cost = Math.min(requests, limit);
      const now = this.now().getTime();
      while (this.recentPriceRequests.length && now - this.recentPriceRequests[0] >= MINUTE) this.recentPriceRequests.shift();
      if (this.recentPriceRequests.length > limit - cost) {
        const wait = MINUTE - (now - this.recentPriceRequests[this.recentPriceRequests.length - (limit - cost) - 1]);
        if (wait > budget.remainingMs) {
          throw new MarketDataError('rate_limited', `${prices.label} allows ${limit} requests a minute on this plan. Prices fetched so far are kept; refresh again in a minute for the rest.`);
        }
        budget.remainingMs -= wait;
        await this.sleep(wait);
      }
      const started = this.now().getTime();
      for (let index = 0; index < cost; index++) this.recentPriceRequests.push(started);
    }
    return request();
  }

  private async cached<T>(key: string, maxAgeMs: number, load: () => Promise<T>): Promise<T> {
    const hit = this.options.cache.get<T>(key);
    if (hit && 'value' in hit && hit.ageMs <= maxAgeMs) return hit.value;
    if (hit && 'failure' in hit && hit.ageMs <= this.ttl.failureMs) {
      throw new MarketDataError(hit.failure.code as MarketDataErrorCode, hit.failure.message);
    }
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;
    const request = load()
      .then((value) => {
        this.options.cache.set(key, value);
        return value;
      })
      .catch((error: unknown) => {
        if (isPermanentMarketFailure(error)) {
          const failure = error as MarketDataError;
          this.options.cache.setFailure(key, { code: failure.code, message: failure.message });
        }
        throw error;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, request);
    return request;
  }
}
