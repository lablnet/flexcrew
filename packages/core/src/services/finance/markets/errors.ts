import type { MarketDataErrorCode } from '../../../types/financeMarkets.js';

/**
 * A market data failure with a reason the user (or the agent) can act on.
 * Messages never contain API keys or raw provider responses.
 */
export class MarketDataError extends Error {
  constructor(
    readonly code: MarketDataErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'MarketDataError';
  }
}

/** True for failures worth caching briefly, so a missing symbol does not burn a daily quota. */
export function isPermanentMarketFailure(error: unknown): boolean {
  return error instanceof MarketDataError && (error.code === 'not_found' || error.code === 'invalid_input');
}
