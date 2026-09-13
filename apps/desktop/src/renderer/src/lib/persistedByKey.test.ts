import { describe, expect, it } from 'vitest';
import { createKeyedStore } from './persistedByKey.js';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}
const numbers = (storage = memoryStorage()) => ({ storage, store: createKeyedStore<number>({ prefix: 'p.', parse: raw => (Number.isFinite(Number(raw)) ? Number(raw) : null), serialize: String, storage }) });

describe('keyed store', () => {
  it('reads, writes and removes per key, and ignores a missing key or a value that does not parse', () => {
    const { store, storage } = numbers();
    store.write('a', 5);
    expect(store.read('a')).toBe(5);
    expect(store.read('b')).toBeNull();
    expect(store.read(undefined)).toBeNull();
    storage.setItem('p.c', 'not a number');
    expect(store.read('c')).toBeNull();
    store.write('a', null);
    expect(store.read('a')).toBeNull();
  });
  it('prunes entries of chats that are gone and leaves other keys of the storage alone', () => {
    const { store, storage } = numbers();
    store.write('keep', 1); store.write('gone', 2); store.write('gone2', 3);
    storage.setItem('other.key', 'x');
    expect(store.prune(['keep'])).toBe(2);
    expect([...storage.data.keys()].sort()).toEqual(['other.key', 'p.keep']);
  });
  it('never throws when storage fails', () => {
    const broken = { length: 0, key: () => null, getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); }, removeItem: () => { throw new Error('off'); } };
    const { store } = numbers(broken as never);
    expect(store.read('a')).toBeNull();
    expect(() => { store.write('a', 1); store.forget('a'); store.prune([]); }).not.toThrow();
  });
});
