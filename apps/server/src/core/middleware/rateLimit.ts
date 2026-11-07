import type { RequestHandler } from 'express';
import { ApiError } from '../errors/ApiError.js';
import type { RateStore } from './postgresRateStore.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** Bucket key; defaults to the authenticated user id, else the client IP. */
  key?: (req: Parameters<RequestHandler>[0]) => string;
  /** Injectable clock for tests. */
  now?: () => number;
  /** With a shared store the count is kept across instances; `scope` keeps different limiters apart. */
  store?: RateStore;
  scope?: string;
}

/**
 * Fixed-window, in-memory request limiter. Per-instance by design (cheap, no shared store): behind N instances
 * the effective limit is up to N times higher, which is acceptable for abuse protection. Expired buckets are
 * swept lazily so memory stays bounded by active clients.
 */
const MAX_BUCKETS = 10_000;

export function rateLimit(options: RateLimitOptions): RequestHandler {
  const now = options.now ?? Date.now;
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let nextSweep = now() + options.windowMs;

  return (req, res, next) => {
    const time = now();
    if (options.store) {
      const bucket = `${options.scope ?? 'default'}:${options.key?.(req) ?? req.user?.id ?? req.ip ?? 'unknown'}`;
      // A failing store must not take the API down: let the request through and rely on the other limits.
      options.store.hit(bucket, options.windowMs, time).then(({ count, resetAt }) => {
        res.setHeader('RateLimit-Limit', String(options.max));
        res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - count)));
        if (count > options.max) {
          res.setHeader('Retry-After', String(Math.max(1, Math.ceil((resetAt - time) / 1000))));
          next(new ApiError('Too many requests. Please slow down.', 429, 'rate_limited'));
        } else next();
      }, () => next());
      return;
    }
    if (time >= nextSweep || buckets.size >= MAX_BUCKETS) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= time) buckets.delete(key);
      nextSweep = time + options.windowMs;
    }

    const key = options.key?.(req) ?? req.user?.id ?? req.ip ?? 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= time) {
      if (!bucket && buckets.size >= MAX_BUCKETS) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
      bucket = { count: 0, resetAt: time + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - bucket.count)));
    if (bucket.count > options.max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - time) / 1000)));
      next(new ApiError('Too many requests. Please slow down.', 429, 'rate_limited'));
      return;
    }
    next();
  };
}
