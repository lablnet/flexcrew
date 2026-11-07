import { describe, expect, it } from 'vitest';
import { rateLimit } from '../../src/core/middleware/rateLimit.js';
import type { RateStore } from '../../src/core/middleware/postgresRateStore.js';

const run = (limiter: ReturnType<typeof rateLimit>) => new Promise<unknown>((resolve) => limiter({ ip: '1.1.1.1' } as never, { setHeader() {} } as never, (e?: unknown) => resolve(e)));

describe('rateLimit with a shared store', () => {
  it('counts through the store and refuses past the max, scoped per limiter', async () => {
    const counts = new Map<string, number>();
    const store: RateStore = { hit: async (bucket, windowMs, now) => { counts.set(bucket, (counts.get(bucket) ?? 0) + 1); return { count: counts.get(bucket)!, resetAt: now + windowMs }; } };
    const limiter = rateLimit({ windowMs: 1000, max: 2, store, scope: 'a' });
    expect(await run(limiter)).toBeUndefined();
    expect(await run(limiter)).toBeUndefined();
    expect(await run(limiter)).toMatchObject({ statusCode: 429 });
    expect([...counts.keys()]).toEqual(['a:1.1.1.1']);
  });

  it('lets requests through when the store fails', async () => {
    const store: RateStore = { hit: async () => { throw new Error('db down'); } };
    expect(await run(rateLimit({ windowMs: 1000, max: 1, store }))).toBeUndefined();
  });
});
