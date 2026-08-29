import type { FetchLike } from '../../../../src/services/finance/markets/http.js';

export interface RecordedRequest {
  url: string;
  headers: Record<string, string>;
}

type Reply = { status?: number; body: unknown } | Error;

/**
 * A scripted fetch: each request is matched against the routes in order by URL substring.
 * Records every request so tests can check what would have left the machine.
 */
export function fakeFetch(routes: Array<[string, Reply | ((url: string) => Reply)]>): FetchLike & { requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const impl = async (url: string, init?: { headers?: Record<string, string> }) => {
    requests.push({ url, headers: init?.headers ?? {} });
    const route = routes.find(([fragment]) => url.includes(fragment));
    if (!route) throw new Error(`Unexpected request: ${url}`);
    const reply = typeof route[1] === 'function' ? route[1](url) : route[1];
    if (reply instanceof Error) throw reply;
    const status = reply.status ?? 200;
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body)) };
  };
  return Object.assign(impl, { requests });
}

/** Real response shapes captured from the providers on 2026-11-26. */
export const fixtures = {
  alphaQuote: {
    'Global Quote': {
      '01. symbol': 'IBM',
      '02. open': '233.5100',
      '05. price': '243.4700',
      '07. latest trading day': '2026-11-25',
      '08. previous close': '235.6200',
    },
  },
  alphaHistory: {
    'Meta Data': { '2. Symbol': 'IBM' },
    'Time Series (Daily)': {
      '2026-11-25': { '1. open': '233.5100', '4. close': '243.4700' },
      '2026-11-24': { '1. open': '230.0000', '4. close': '235.6200' },
      '2026-11-21': { '1. open': '229.0000', '4. close': '231.1000' },
    },
  },
  alphaDemoNotice: { Information: 'The **demo** API key is for demo purposes only. Please claim your free API key.' },
  alphaRateLimit: { Information: 'We have detected your API key and our standard API rate limit is 25 requests per day.' },
  twelveQuote: { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: 'USD', datetime: '2026-11-25', close: '355.57999', previous_close: '354.070007' },
  twelveHistory: {
    meta: { symbol: 'AAPL', interval: '1day', currency: 'USD' },
    values: [
      { datetime: '2026-11-25', close: '355.57999' },
      { datetime: '2026-11-24', close: '354.070007' },
      { datetime: '2026-11-23', close: '349.079987' },
    ],
    status: 'ok',
  },
  twelveBadKey: { code: 401, message: '**apikey** parameter is incorrect or not specified.', status: 'error' },
  frankfurterRates: [{ date: '2026-11-26', base: 'USD', quote: 'PKR', rate: 276.99 }],
};
