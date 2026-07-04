import { ApiError } from '../errors/ApiError.js';

/** Caps simultaneous operations per key (e.g. sandbox runs per user). Rejects instead of queueing so load cannot pile up. */
export class ConcurrencyLimiter {
  private readonly active = new Map<string, number>();

  constructor(private readonly max: number, private readonly message: string) {}

  async run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const current = this.active.get(key) ?? 0;
    if (current >= this.max) throw new ApiError(this.message, 429, 'too_many_requests');
    this.active.set(key, current + 1);
    try {
      return await work();
    } finally {
      const remaining = (this.active.get(key) ?? 1) - 1;
      if (remaining <= 0) this.active.delete(key); else this.active.set(key, remaining);
    }
  }
}
