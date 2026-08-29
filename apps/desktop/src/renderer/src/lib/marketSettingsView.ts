import type { MarketDataSettings } from '@flexcrew/core/types/financeMarkets.js';

/**
 * Plain-language copy for Settings → Market data. Limits quoted here were checked against
 * each provider's own pricing page; keep them in sync with docs/finance.md.
 */
export const MARKET_PROVIDER_OPTIONS: ReadonlyArray<{ value: MarketDataSettings['priceProvider']; label: string; description: string }> = [
  { value: 'none', label: 'Exchange rates only', description: 'No API key needed. Finance can convert between currencies, but cannot look up prices for your holdings.' },
  { value: 'twelvedata', label: 'Twelve Data', description: 'The free key allows 800 requests a day and 8 a minute, for personal or test use. Covers US stocks and ETFs, forex and crypto. Reports each price’s currency. With more than 16 holdings, a refresh loads the rest a minute later.' },
  { value: 'alphavantage', label: 'Alpha Vantage', description: 'The free key allows 25 requests a day with end-of-day prices, for personal, non-commercial use. Does not report a currency, so set each holding’s currency carefully.' },
];

/** What the API key field should say, depending on whether a key is saved for the chosen provider. */
export function marketKeyStatus(provider: MarketDataSettings['priceProvider'], savedProvider: MarketDataSettings['priceProvider'], hasSavedKey: boolean): string {
  if (provider === 'none') return 'No key needed.';
  if (hasSavedKey && provider === savedProvider) return 'A key is saved securely. Enter a new one only to replace it.';
  return 'Paste your API key. It is stored encrypted on this computer and only sent to the provider.';
}
