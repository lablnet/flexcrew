import { describe, expect, it } from 'vitest';
import { ProviderLimiter, isRateLimitError, limiterKey, retryAfterMs, type LimiterWait } from '../../../src/services/llm/providerLimiter.js';

/** Fake time: `sleep` parks until `advance` moves the clock past its deadline. */
function fakeTime() {
  let now = 1_000_000;
  const sleepers: Array<{ at: number; resolve: () => void; reject: (e: Error) => void; signal?: AbortSignal }> = [];
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  return {
    now: () => now,
    sleeps: [] as number[],
    sleep(this: { sleeps: number[] }, ms: number, signal?: AbortSignal) {
      this.sleeps.push(Math.round(ms));
      return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('Interrupted'));
        const entry = { at: now + ms, resolve, reject, signal };
        sleepers.push(entry);
        signal?.addEventListener('abort', () => { sleepers.splice(sleepers.indexOf(entry), 1); reject(new Error('Interrupted')); }, { once: true });
      });
    },
    async advance(ms: number) {
      now += ms;
      for (const entry of [...sleepers]) if (entry.at <= now) { sleepers.splice(sleepers.indexOf(entry), 1); entry.resolve(); }
      await flush();
    },
    flush,
  };
}

function limiter(options: Partial<ConstructorParameters<typeof ProviderLimiter>[0]> = {}) {
  const time = fakeTime();
  const instance = new ProviderLimiter({ maxConcurrent: 2, baseDelayMs: 1000, maxDelayMs: 60_000, now: time.now, sleep: time.sleep.bind(time), random: () => 0.5, ...options });
  return { instance, time };
}

const rateLimited = (headers?: Record<string, string>) => Object.assign(new Error('429 Too Many Requests'), { status: 429, headers });
/** A call that stays open until `finish` is called. */
function pending<T>(value: T) {
  let finish!: () => void;
  const promise = new Promise<T>(resolve => { finish = () => resolve(value); });
  return { call: () => promise, finish };
}

describe('ProviderLimiter', () => {
  it('never runs more calls at once than the cap, and serves waiters in order', async () => {
    const { instance, time } = limiter();
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const gates = Array.from({ length: 6 }, (_, i) => pending(i));
    const results = gates.map((gate, i) => instance.run('openai:k', async () => {
      running += 1; peak = Math.max(peak, running); order.push(i);
      const value = await gate.call();
      running -= 1;
      return value;
    }));
    await time.flush();
    expect(instance.stats('openai:k')).toEqual({ active: 2, queued: 4, pausedUntil: 0 });
    for (const gate of gates) { gate.finish(); await time.flush(); }
    expect(await Promise.all(results)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
    expect(instance.stats('openai:k')).toEqual({ active: 0, queued: 0, pausedUntil: 0 });
  });

  it('limits each credential separately', async () => {
    const { instance, time } = limiter({ maxConcurrent: 1 });
    const a = pending('a');
    const b = pending('b');
    const first = instance.run('openai:one', a.call);
    const second = instance.run('openai:two', b.call);
    await time.flush();
    expect(instance.stats('openai:one').active).toBe(1);
    expect(instance.stats('openai:two').active).toBe(1);
    a.finish(); b.finish();
    expect(await Promise.all([first, second])).toEqual(['a', 'b']);
  });

  it('honours Retry-After and then succeeds', async () => {
    const { instance, time } = limiter();
    let calls = 0;
    const waits: Array<LimiterWait | null> = [];
    const result = instance.run('anthropic:k', async () => {
      calls += 1;
      if (calls === 1) throw rateLimited({ 'retry-after': '7' });
      return 'ok';
    }, { onWait: wait => waits.push(wait) });
    await time.flush();
    expect(calls).toBe(1);
    // 7 s as asked, plus up to 1 s of jitter (random = 0.5).
    expect(time.sleeps).toEqual([7500]);
    expect(waits[0]).toMatchObject({ reason: 'rate-limit' });
    await time.advance(7499);
    expect(calls).toBe(1);
    await time.advance(1);
    expect(await result).toBe('ok');
    expect(calls).toBe(2);
    expect(waits.at(-1)).toBeNull();
  });

  it('a rate limit in one agent pauses the other agents on the same key, not other keys', async () => {
    const { instance, time } = limiter();
    let first = 0;
    const one = instance.run('openai:k', async () => { if (++first === 1) throw rateLimited({ 'retry-after': '5' }); return 'one'; });
    await time.flush();
    let started = false;
    const two = instance.run('openai:k', async () => { started = true; return 'two'; });
    const other = instance.run('openai:other', async () => 'other');
    await time.flush();
    expect(await other).toBe('other');
    expect(started).toBe(false);
    await time.advance(5500);
    expect(await Promise.all([one, two])).toEqual(['one', 'two']);
    expect(started).toBe(true);
  });

  it('backs off with jitter when the provider does not say how long', async () => {
    const { instance, time } = limiter({ maxRetries: 3 });
    let calls = 0;
    const result = instance.run('k', async () => { if (++calls <= 3) throw rateLimited(); return 'ok'; });
    for (const step of [1000, 2000, 4000]) { await time.flush(); await time.advance(step); }
    expect(await result).toBe('ok');
    // Half fixed, half random (0.5): 750, 1500, 3000.
    expect(time.sleeps).toEqual([750, 1500, 3000]);
  });

  it('caps a wait at the maximum, also for a huge Retry-After', async () => {
    const { instance, time } = limiter({ maxDelayMs: 10_000 });
    let calls = 0;
    const result = instance.run('k', async () => { if (++calls === 1) throw rateLimited({ 'retry-after': '3600' }); return 'ok'; });
    await time.flush();
    expect(time.sleeps).toEqual([10_000]);
    await time.advance(10_000);
    expect(await result).toBe('ok');
  });

  it('gives up after the retry limit and passes other errors on at once', async () => {
    const { instance, time } = limiter({ maxRetries: 2 });
    let calls = 0;
    const result = instance.run('k', async () => { calls += 1; throw rateLimited({ 'retry-after': '1' }); });
    const outcome = result.then(() => 'resolved', error => error.status);
    for (let i = 0; i < 3; i++) { await time.flush(); await time.advance(2000); }
    expect(await outcome).toBe(429);
    expect(calls).toBe(3);

    let others = 0;
    await expect(instance.run('k2', async () => { others += 1; throw new Error('bad request'); })).rejects.toThrow('bad request');
    expect(others).toBe(1);
    expect(instance.stats('k').active).toBe(0);
    expect(instance.stats('k2').active).toBe(0);
  });

  it('a stopped chat leaves the queue and the rate-limit wait without taking a slot', async () => {
    const { instance, time } = limiter({ maxConcurrent: 1 });
    const holder = pending('held');
    const held = instance.run('k', holder.call);
    await time.flush();

    const queued = new AbortController();
    let ran = false;
    const waiting = instance.run('k', async () => { ran = true; return 'x'; }, { signal: queued.signal }).catch(e => e.message);
    await time.flush();
    expect(instance.stats('k').queued).toBe(1);
    queued.abort();
    expect(await waiting).toBe('Interrupted');
    expect(instance.stats('k').queued).toBe(0);
    holder.finish();
    expect(await held).toBe('held');
    expect(ran).toBe(false);
    expect(instance.stats('k').active).toBe(0);

    const paused = new AbortController();
    let calls = 0;
    const limited = instance.run('k', async () => { calls += 1; throw rateLimited({ 'retry-after': '30' }); }, { signal: paused.signal }).catch(e => e.message);
    await time.flush();
    paused.abort();
    expect(await limited).toBe('Interrupted');
    expect(calls).toBe(1);
    expect(instance.stats('k').active).toBe(0);
    await expect(instance.run('k', async () => 'never', { signal: paused.signal })).rejects.toThrow('Interrupted');
  });

  it('acquire holds a slot until released, once', async () => {
    const { instance, time } = limiter({ maxConcurrent: 1 });
    const release = await instance.acquire('k');
    let second = false;
    const next = instance.acquire('k').then(r => { second = true; return r; });
    await time.flush();
    expect(second).toBe(false);
    release();
    release();
    const releaseNext = await next;
    expect(instance.stats('k').active).toBe(1);
    releaseNext();
    expect(instance.stats('k').active).toBe(0);
  });
});

describe('rate limit helpers', () => {
  it('recognises rate-limit errors', () => {
    expect(isRateLimitError({ status: 429 })).toBe(true);
    expect(isRateLimitError({ response: { status: 429 } })).toBe(true);
    expect(isRateLimitError({ lc_error_code: 'MODEL_RATE_LIMIT' })).toBe(true);
    expect(isRateLimitError({ code: 'rate_limit_exceeded' })).toBe(true);
    expect(isRateLimitError({ status: 500 })).toBe(false);
    expect(isRateLimitError(new Error('x'))).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
    expect(isRateLimitError('429')).toBe(false);
  });

  it('reads Retry-After in seconds, as a date, in ms and from Headers', () => {
    const now = Date.parse('2026-11-25T10:00:00Z');
    expect(retryAfterMs({ headers: { 'retry-after': '12' } }, now)).toBe(12_000);
    expect(retryAfterMs({ headers: { 'retry-after-ms': '250', 'retry-after': '12' } }, now)).toBe(250);
    expect(retryAfterMs({ headers: { 'retry-after': 'Wed, 25 Nov 2026 10:00:30 GMT' } }, now)).toBe(30_000);
    expect(retryAfterMs({ response: { headers: new Headers({ 'retry-after': '3' }) } }, now)).toBe(3000);
    expect(retryAfterMs({ headers: { 'retry-after': 'soon' } }, now)).toBeUndefined();
    expect(retryAfterMs({ headers: { 'retry-after': '-5' } }, now)).toBeUndefined();
    expect(retryAfterMs({}, now)).toBeUndefined();
    expect(retryAfterMs(null, now)).toBeUndefined();
  });

  it('builds a key that does not contain the credential', () => {
    const key = limiterKey('openai', 'sk-very-secret-value');
    expect(key).toMatch(/^openai:[0-9a-f]{16}$/);
    expect(key).not.toContain('secret');
    expect(limiterKey('openai', 'sk-very-secret-value')).toBe(key);
    expect(limiterKey('openai', 'sk-another')).not.toBe(key);
    expect(limiterKey('ollama', undefined)).toBe('ollama:none');
  });
});

describe('Retry-After in a plain headers object', () => {
  it('is found whatever the letter case of its name', () => {
    for (const name of ['retry-after', 'Retry-After', 'RETRY-AFTER']) {
      expect(retryAfterMs({ status: 429, headers: { [name]: '3' } }, 0)).toBe(3000);
    }
  });
});
