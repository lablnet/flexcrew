import { MarketDataError } from './errors.js';

/** The subset of `fetch` the adapters use, injected so tests never touch the network. */
export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface JsonRequest {
  url: string;
  headers?: Record<string, string>;
  /** Provider name for error messages. */
  provider: string;
  timeoutMs?: number;
}

/** Responses larger than this are refused: daily history for one symbol is far smaller. */
const MAX_RESPONSE_CHARS = 2_000_000;
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * GET a JSON document with a timeout and a size cap, mapping transport failures to
 * MarketDataError. Status handling specific to a provider (bodies that say "rate limit"
 * with HTTP 200) stays in that provider's adapter.
 */
export async function getJson(fetchImpl: FetchLike, request: JsonRequest): Promise<unknown> {
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(request.url, {
      headers: { Accept: 'application/json', ...request.headers },
      signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = (error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError';
    throw new MarketDataError('unavailable', timedOut ? `${request.provider} did not answer in time. Try again shortly.` : `Could not reach ${request.provider}. Check your internet connection.`);
  }
  if (response.status === 429) throw new MarketDataError('rate_limited', `${request.provider} rate limit reached. Try again later.`);
  if (response.status === 401) throw new MarketDataError('invalid_key', `${request.provider} rejected the API key. Check it in Settings.`);
  // 403 is "not allowed for this key": usually a plan that does not include the request.
  if (response.status === 403) throw new MarketDataError('plan_limited', `${request.provider} refused this request. If you use a paid plan, it may not include this; otherwise try again later.`);
  if (response.status === 404) throw new MarketDataError('not_found', `${request.provider} has no data for that request.`);
  if (!response.ok) throw new MarketDataError('unavailable', `${request.provider} returned HTTP ${response.status}. Try again later.`);
  // Refuse an announced oversized body before reading it; the length check below covers the rest.
  const announced = Number(response.headers?.get('content-length') ?? 0);
  if (announced > MAX_RESPONSE_CHARS) throw new MarketDataError('invalid_response', `${request.provider} sent an unexpectedly large response.`);
  const text = await response.text();
  if (text.length > MAX_RESPONSE_CHARS) throw new MarketDataError('invalid_response', `${request.provider} sent an unexpectedly large response.`);
  try {
    return JSON.parse(text);
  } catch {
    throw new MarketDataError('invalid_response', `${request.provider} sent a response that is not JSON.`);
  }
}
