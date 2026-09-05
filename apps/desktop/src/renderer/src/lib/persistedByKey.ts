/**
 * Small values remembered per key (one per chat) in `localStorage`: the one place that touches
 * storage for them, so a failure (storage off, a full disk) never throws into the UI and a value
 * that does not parse reads as "nothing stored". Keys of chats that no longer exist can be pruned.
 */
export interface KeyedStore<T> {
  read(key: string | undefined): T | null;
  /** `null` removes the entry. */
  write(key: string | undefined, value: T | null): void;
  forget(key: string): void;
  /** Remove every entry whose key is not in `keep`; returns how many were removed. */
  prune(keep: Iterable<string>): number;
}

export function createKeyedStore<T>(options: {
  prefix: string;
  parse(raw: string): T | null;
  serialize(value: T): string;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
}): KeyedStore<T> {
  const storage = () => options.storage ?? window.localStorage;
  const full = (key: string) => `${options.prefix}${key}`;
  return {
    read(key) {
      if (!key) return null;
      try {
        const raw = storage().getItem(full(key));
        return raw === null ? null : options.parse(raw);
      } catch {
        return null;
      }
    },
    write(key, value) {
      if (!key) return;
      try {
        if (value === null) storage().removeItem(full(key));
        else storage().setItem(full(key), options.serialize(value));
      } catch {
        // Storage unavailable: the value lasts for this session.
      }
    },
    forget(key) {
      try { storage().removeItem(full(key)); } catch { /* nothing to forget */ }
    },
    prune(keep) {
      const wanted = new Set(keep);
      let removed = 0;
      try {
        const names: string[] = [];
        for (let index = 0; index < storage().length; index += 1) {
          const name = storage().key(index);
          if (name?.startsWith(options.prefix)) names.push(name);
        }
        for (const name of names) {
          if (wanted.has(name.slice(options.prefix.length))) continue;
          storage().removeItem(name);
          removed += 1;
        }
      } catch {
        // Pruning is housekeeping; a failure leaves the entries for the next time.
      }
      return removed;
    },
  };
}
