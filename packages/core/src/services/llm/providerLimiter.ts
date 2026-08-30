/**
 * Shares one provider credential fairly between several agents. Per key (provider + credential)
 * it caps how many model calls run at once, and when the provider says "slow down" it pauses every
 * caller of that key until the provider's `Retry-After` (or a jittered backoff) has passed, then
 * retries. One instance is owned by the host and reached through `AgentScope.providerLimiter`;
 * there is no module-level limiter.
 *
 * Time, sleeping and randomness are injected, so the behaviour is tested without real waiting.
 */
import { createHash } from 'node:crypto';

export interface ProviderLimiterOptions {
  /** Model calls allowed at once per key. */
  maxConcurrent?: number;
  /** Retries after a rate-limit answer before the error is passed on. */
  maxRetries?: number;
  /** First backoff when the provider gives no `Retry-After`. Doubles per attempt. */
  baseDelayMs?: number;
  /** Longest single wait, also for a `Retry-After` the provider sends. */
  maxDelayMs?: number;
  now?: () => number;
  /** Resolves after `ms`, or rejects when `signal` aborts first. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** 0..1, for jitter. */
  random?: () => number;
}

export interface LimiterCallOptions {
  signal?: AbortSignal;
  /** Called when this call starts waiting (queue or rate limit) and with null when it stops waiting. */
  onWait?: (wait: LimiterWait | null) => void;
}

export interface LimiterWait {
  reason: 'queue' | 'rate-limit';
  /** When the wait is expected to end (rate limit only). */
  until?: number;
}

export const RATE_LIMIT_WAIT_MESSAGE = 'Waiting for the provider\'s rate limit';

const DEFAULTS = { maxConcurrent: 4, maxRetries: 5, baseDelayMs: 1000, maxDelayMs: 60_000 };

interface KeyState {
  active: number;
  /** Callers waiting for a slot, first in first out. */
  queue: Array<() => void>;
  /** No call of this key starts before this time. */
  pausedUntil: number;
}

/** A key for a provider credential that never contains the credential itself. */
export function limiterKey(provider: string, credential: string | undefined): string {
  const fingerprint = credential ? createHash('sha256').update(credential).digest('hex').slice(0, 16) : 'none';
  return `${provider}:${fingerprint}`;
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers) return undefined;
  const getter = (headers as { get?: (key: string) => unknown }).get;
  // A plain object keeps its names as the server wrote them (`Retry-After`): look names up without regard to case.
  const plain = headers as Record<string, unknown>;
  const key = typeof getter === 'function' ? undefined : Object.keys(plain).find(candidate => candidate.toLowerCase() === name.toLowerCase());
  const value = typeof getter === 'function' ? getter.call(headers, name) : key === undefined ? undefined : plain[key];
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined;
}

/** Whether an error from a model call means "too many requests". */
export function isRateLimitError(error: unknown): boolean {
  const e = error as { status?: unknown; statusCode?: unknown; code?: unknown; lc_error_code?: unknown; response?: { status?: unknown } } | null;
  if (!e || typeof e !== 'object') return false;
  return e.status === 429 || e.statusCode === 429 || e.response?.status === 429 || e.lc_error_code === 'MODEL_RATE_LIMIT' || e.code === 'rate_limit_exceeded';
}

/**
 * Milliseconds the provider asked us to wait, from `Retry-After` (seconds or an HTTP date) or
 * `retry-after-ms`. Undefined when it did not say, or said something unusable.
 */
export function retryAfterMs(error: unknown, now: number): number | undefined {
  const e = error as { headers?: unknown; response?: { headers?: unknown } } | null;
  const headers = e?.headers ?? e?.response?.headers;
  const ms = Number(headerValue(headers, 'retry-after-ms'));
  if (Number.isFinite(ms) && ms >= 0) return ms;
  const raw = headerValue(headers, 'retry-after');
  if (raw === undefined) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds >= 0 ? seconds * 1000 : undefined;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Interrupted'));
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(new Error('Interrupted')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class ProviderLimiter {
  private readonly keys = new Map<string, KeyState>();
  private readonly options: Required<ProviderLimiterOptions>;

  constructor(options: ProviderLimiterOptions = {}) {
    this.options = {
      maxConcurrent: Math.max(1, Math.floor(options.maxConcurrent ?? DEFAULTS.maxConcurrent)),
      maxRetries: Math.max(0, Math.floor(options.maxRetries ?? DEFAULTS.maxRetries)),
      baseDelayMs: options.baseDelayMs ?? DEFAULTS.baseDelayMs,
      maxDelayMs: options.maxDelayMs ?? DEFAULTS.maxDelayMs,
      now: options.now ?? Date.now,
      sleep: options.sleep ?? defaultSleep,
      random: options.random ?? Math.random,
    };
  }

  /** Calls running and waiting for `key` (for tests and status displays). */
  stats(key: string): { active: number; queued: number; pausedUntil: number } {
    const state = this.keys.get(key);
    return { active: state?.active ?? 0, queued: state?.queue.length ?? 0, pausedUntil: state?.pausedUntil ?? 0 };
  }

  /**
   * Run a model call under the limit for `key`. Rate-limit errors are retried after the pause;
   * every other error, and an abort, is passed on at once.
   */
  async run<T>(key: string, call: () => Promise<T>, options: LimiterCallOptions = {}): Promise<T> {
    const release = await this.acquire(key, options);
    try {
      return await this.callWithRetry(key, call, options);
    } finally {
      release();
    }
  }

  /**
   * Take a slot for a call the caller drives itself (a stream). The returned function gives the
   * slot back and is safe to call more than once.
   */
  async acquire(key: string, options: LimiterCallOptions = {}): Promise<() => void> {
    const state = this.state(key);
    if (options.signal?.aborted) throw new Error('Interrupted');
    if (state.active >= this.options.maxConcurrent) {
      options.onWait?.({ reason: 'queue' });
      try {
        await this.waitForSlot(state, options.signal);
      } finally {
        options.onWait?.(null);
      }
    } else {
      state.active += 1;
    }
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.release(state);
    };
    try {
      await this.waitForPause(state, options);
    } catch (error) {
      release();
      throw error;
    }
    return release;
  }

  /** Tell the limiter that `key` was rate limited (for callers that drive their own stream). */
  noteRateLimit(key: string, error: unknown, attempt = 0): number {
    return this.pause(this.state(key), error, attempt);
  }

  private async callWithRetry<T>(key: string, call: () => Promise<T>, options: LimiterCallOptions): Promise<T> {
    const state = this.state(key);
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (!isRateLimitError(error) || attempt >= this.options.maxRetries || options.signal?.aborted) throw error;
        this.pause(state, error, attempt);
        await this.waitForPause(state, options);
      }
    }
  }

  /** Pause every caller of the key; a longer pause already in place is kept. Returns the pause end. */
  private pause(state: KeyState, error: unknown, attempt: number): number {
    const now = this.options.now();
    const asked = retryAfterMs(error, now);
    const backoff = this.options.baseDelayMs * 2 ** attempt;
    // Full jitter on our own backoff, so agents do not all retry in the same instant. A wait the
    // provider asked for is honoured as given, plus a little jitter for the same reason.
    const delay = asked !== undefined
      ? asked + this.options.random() * Math.min(1000, this.options.baseDelayMs)
      : backoff / 2 + this.options.random() * (backoff / 2);
    state.pausedUntil = Math.max(state.pausedUntil, now + Math.min(this.options.maxDelayMs, delay));
    return state.pausedUntil;
  }

  private async waitForPause(state: KeyState, options: LimiterCallOptions): Promise<void> {
    let waiting = false;
    try {
      // Re-checked after each sleep: another agent's call may have extended the pause meanwhile.
      for (let remaining = state.pausedUntil - this.options.now(); remaining > 0; remaining = state.pausedUntil - this.options.now()) {
        waiting = true;
        options.onWait?.({ reason: 'rate-limit', until: state.pausedUntil });
        await this.options.sleep(remaining, options.signal);
      }
    } finally {
      if (waiting) options.onWait?.(null);
    }
  }

  private waitForSlot(state: KeyState, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const grant = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        // A stopped chat leaves the queue without taking a slot.
        const index = state.queue.indexOf(grant);
        if (index >= 0) state.queue.splice(index, 1);
        reject(new Error('Interrupted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      state.queue.push(grant);
    });
  }

  private release(state: KeyState): void {
    const next = state.queue.shift();
    // The slot passes straight to the next waiter, so `active` never exceeds the cap.
    if (next) next();
    else state.active -= 1;
  }

  private state(key: string): KeyState {
    let state = this.keys.get(key);
    if (!state) {
      state = { active: 0, queue: [], pausedUntil: 0 };
      this.keys.set(key, state);
    }
    return state;
  }
}
