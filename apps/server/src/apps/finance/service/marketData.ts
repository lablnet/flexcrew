export interface Candle { date: string; close: number }

const SYMBOL = /^[A-Z0-9.^-]{1,15}$/;
const MAX_CSV_BYTES = 2_000_000;

/** Stooq lists US stocks as `aapl.us`; a symbol that already has a market suffix is used as written. */
export function stooqSymbol(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  if (!SYMBOL.test(upper)) return null;
  return (upper.includes('.') || upper.startsWith('^') ? upper : `${upper}.US`).toLowerCase();
}

/** Parses Stooq's daily CSV (`Date,Open,High,Low,Close,Volume`), oldest first. "No data" or junk gives []. */
export function parseStooqCsv(csv: string): Candle[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = (lines.shift() ?? '').toLowerCase().split(',');
  const dateAt = header.indexOf('date');
  const closeAt = header.indexOf('close');
  if (dateAt < 0 || closeAt < 0) return [];
  const out: Candle[] = [];
  for (const line of lines) {
    const cells = line.split(',');
    const close = Number(cells[closeAt]);
    const date = cells[dateAt] ?? '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(close) && close > 0) out.push({ date, close });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Daily closes for a symbol, last `days` entries. The host is fixed, so no user-supplied URL is fetched. */
export async function fetchHistory(fetchImpl: typeof fetch, symbol: string, days: number): Promise<Candle[]> {
  const code = stooqSymbol(symbol);
  if (!code) return [];
  const response = await fetchImpl(`https://stooq.com/q/d/l/?s=${encodeURIComponent(code)}&i=d`, { signal: AbortSignal.timeout(10_000), headers: { Accept: 'text/csv' } });
  if (!response.ok) return [];
  const text = (await response.text()).slice(0, MAX_CSV_BYTES);
  return parseStooqCsv(text).slice(-Math.max(2, Math.min(days, 1000)));
}
