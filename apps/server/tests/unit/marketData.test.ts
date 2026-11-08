import { describe, expect, it } from 'vitest';
import { fetchHistory, parseStooqCsv, stooqSymbol } from '../../src/apps/finance/service/marketData.js';

const csv = 'Date,Open,High,Low,Close,Volume\n2026-01-03,1,1,1,12.5,10\n2026-01-02,1,1,1,11,10\nbad,1,1,1,1,1\n2026-01-04,1,1,1,0,1';

describe('stooqSymbol', () => {
  it('maps plain tickers to US listings and keeps suffixed ones', () => {
    expect(stooqSymbol('aapl')).toBe('aapl.us');
    expect(stooqSymbol('vod.uk')).toBe('vod.uk');
    expect(stooqSymbol('^spx')).toBe('^spx');
  });
  it('refuses anything that is not a ticker', () => {
    for (const bad of ['', 'a b', 'x/../y', 'a&b=c', 'a'.repeat(40), 'http://x']) expect(stooqSymbol(bad)).toBeNull();
  });
});

describe('parseStooqCsv', () => {
  it('returns valid rows oldest first and drops bad ones', () => {
    expect(parseStooqCsv(csv)).toEqual([{ date: '2026-01-02', close: 11 }, { date: '2026-01-03', close: 12.5 }]);
  });
  it('gives nothing for "No data"', () => expect(parseStooqCsv('No data')).toEqual([]));
});

describe('fetchHistory', () => {
  it('asks the fixed host with the mapped symbol and trims to the last days', async () => {
    let asked = '';
    const rows = Array.from({ length: 10 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')},1,1,1,${i + 1},1`).join('\n');
    const fetchImpl = (async (url: string) => { asked = url; return new Response(`Date,Open,High,Low,Close,Volume\n${rows}`); }) as never;
    const out = await fetchHistory(fetchImpl, 'msft', 3);
    expect(asked.startsWith('https://stooq.com/q/d/l/?s=msft.us')).toBe(true);
    expect(out.map((c) => c.close)).toEqual([8, 9, 10]);
  });
  it('does not fetch for a bad symbol', async () => {
    expect(await fetchHistory((() => { throw new Error('no'); }) as never, 'a b', 5)).toEqual([]);
  });
});
