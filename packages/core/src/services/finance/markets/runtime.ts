import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import type { MarketDataSettings, MarketPriceProviderId } from '../../../types/financeMarkets.js';
import { AlphaVantagePriceProvider } from './adapters/alphaVantage.js';
import { FrankfurterFxProvider } from './adapters/frankfurter.js';
import { TwelveDataPriceProvider } from './adapters/twelveData.js';
import { MarketDataCache } from './cache.js';
import { MarketDataError } from './errors.js';
import type { FetchLike } from './http.js';
import type { PriceProvider } from './ports.js';
import { MarketDataService } from './service.js';

/** What the host knows: the saved preferences and, when one is saved, the price provider key. */
export interface MarketDataRuntimeConfig {
  settings: MarketDataSettings;
  apiKey?: string;
}

type ConfigResolver = () => MarketDataRuntimeConfig;

let resolver: ConfigResolver | undefined;
let built: { fingerprint: string; service: MarketDataService } | undefined;
let cache: { file: string; value: MarketDataCache } | undefined;

/** One cache per file, shared by every service built from it, so batched writes never race. */
function sharedCache(): MarketDataCache {
  const file = path.join(getFlexCrewHome(), 'finance', 'market', 'cache.json');
  if (cache?.file !== file) {
    cache?.value.flush();
    cache = { file, value: new MarketDataCache(file) };
  }
  return cache.value;
}

/**
 * Host-owned boundary, like the model credential resolver: the desktop app supplies settings
 * and the decrypted key on demand, so keys never enter AgentConfig, history or the renderer.
 */
export function setMarketDataConfigResolver(value: ConfigResolver | undefined): void {
  resolver = value;
  built = undefined;
}

/** Create the price adapter for a provider id. */
export function createPriceProvider(id: MarketPriceProviderId, apiKey: string, fetchImpl: FetchLike): PriceProvider {
  if (!apiKey.trim()) throw new MarketDataError('not_configured', 'Add an API key for the price provider in Settings → Market data.');
  return id === 'alphavantage' ? new AlphaVantagePriceProvider(apiKey, fetchImpl) : new TwelveDataPriceProvider(apiKey, fetchImpl);
}

/** Build a service from explicit parts. Used by the shared accessor below and by tests. */
export function createMarketDataService(config: MarketDataRuntimeConfig, fetchImpl: FetchLike, cache: MarketDataCache): MarketDataService {
  const { priceProvider } = config.settings;
  const prices = priceProvider !== 'none' && config.apiKey ? createPriceProvider(priceProvider, config.apiKey, fetchImpl) : undefined;
  return new MarketDataService({ prices, fx: new FrankfurterFxProvider(fetchImpl), cache, cacheScope: keyScope(config.apiKey) });
}

/** A short, one-way tag for an API key. It separates cached answers per key without storing the key. */
function keyScope(apiKey?: string): string {
  return apiKey ? createHash('sha256').update(apiKey).digest('hex').slice(0, 16) : '';
}

/**
 * The market data service for the current settings. Throws a 'disabled' MarketDataError until
 * the user turns market data on, so no symbol or currency leaves the machine before that.
 * The service (and its in-flight request sharing) is reused until the settings or key change.
 */
export function getMarketDataService(): MarketDataService {
  const config = resolver?.();
  if (!config?.settings.enabled) {
    throw new MarketDataError('disabled', 'Live market data is turned off. Turn it on in Settings → Market data.');
  }
  // Hash rather than keep the raw key in a comparison string.
  const fingerprint = `${config.settings.priceProvider}:${keyScope(config.apiKey)}`;
  if (built?.fingerprint !== fingerprint) {
    built = { fingerprint, service: createMarketDataService(config, globalThis.fetch as FetchLike, sharedCache()) };
  }
  return built.service;
}
