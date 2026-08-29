import * as fs from 'node:fs';
import { writePrivateFile } from '../../workspace/jsonFileStore.js';

interface CacheEntry {
  storedAt: number;
  value?: unknown;
  /** A remembered permanent failure (unknown symbol), so it is not retried against a daily quota. */
  failure?: { code: string; message: string };
}

export type CachedResult<T> = ({ value: T } | { failure: { code: string; message: string } }) & { ageMs: number };

/**
 * Small disk cache for market responses. Providers' free tiers allow few requests a day,
 * so quotes, histories and rates are reused until they are older than the caller allows.
 *
 * The cache is disposable: an unreadable file is ignored and replaced. Entries hold only
 * public market data, but the file is private because the symbols reveal what a user holds.
 */
export class MarketDataCache {
  private entries: Map<string, CacheEntry> | null = null;
  private pendingWrite: ReturnType<typeof setTimeout> | null = null;

  constructor(
    /** null keeps the cache in memory only (tests, or when no home folder is writable). */
    private readonly file: string | null,
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 500,
    /** Writes are batched so a valuation of many symbols writes the file once, off the hot path. */
    private readonly writeDelayMs = 1000
  ) {}

  /** Write pending changes now (tests, or before the app quits). */
  flush(): void {
    if (this.pendingWrite) clearTimeout(this.pendingWrite);
    this.pendingWrite = null;
    if (this.entries) this.persist(this.entries);
  }

  /** The cached value or failure with its age; callers decide what is still fresh enough. */
  get<T>(key: string): CachedResult<T> | undefined {
    const entry = this.load().get(key);
    if (!entry) return undefined;
    const ageMs = Math.max(0, this.now() - entry.storedAt);
    return entry.failure ? { failure: entry.failure, ageMs } : { value: entry.value as T, ageMs };
  }

  set(key: string, value: unknown): void {
    this.put(key, { storedAt: this.now(), value });
  }

  setFailure(key: string, failure: { code: string; message: string }): void {
    this.put(key, { storedAt: this.now(), failure });
  }

  private put(key: string, entry: CacheEntry): void {
    const entries = this.load();
    entries.delete(key);
    entries.set(key, entry);
    // Map keeps insertion order, so the first keys are the least recently stored.
    while (entries.size > this.maxEntries) entries.delete(entries.keys().next().value as string);
    this.schedulePersist();
  }

  private schedulePersist(): void {
    if (!this.file || this.pendingWrite) return;
    this.pendingWrite = setTimeout(() => this.flush(), this.writeDelayMs);
    // A pending cache write must never keep the process alive.
    this.pendingWrite.unref?.();
  }

  private load(): Map<string, CacheEntry> {
    if (this.entries) return this.entries;
    this.entries = new Map();
    if (!this.file || !fs.existsSync(this.file)) return this.entries;
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [key, entry] of Object.entries(raw as Record<string, CacheEntry>)) {
          // Keep only well-formed entries; anything else is fetched again.
          const valid = entry && typeof entry === 'object' && Number.isFinite(entry.storedAt)
            && (entry.failure ? typeof entry.failure.code === 'string' && typeof entry.failure.message === 'string' : entry.value !== null && typeof entry.value === 'object');
          if (valid) this.entries.set(key, entry);
        }
      }
    } catch (error) {
      console.warn(`Ignoring unreadable market data cache: ${(error as Error).message}`);
    }
    return this.entries;
  }

  private persist(entries: Map<string, CacheEntry>): void {
    if (!this.file) return;
    try {
      writePrivateFile(this.file, JSON.stringify(Object.fromEntries(entries)));
    } catch (error) {
      // A cache that cannot be written only costs extra requests; never fail the lookup for it.
      console.warn(`Could not write market data cache: ${(error as Error).message}`);
    }
  }
}
