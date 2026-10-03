/**
 * Small things remembered about a chat only while the app is open (a card already answered, a
 * reply already sent). Unlike `createKeyedStore` nothing is written to disk. Every memory is
 * registered here, so deleting a chat forgets all of them with one call (`forgetSessionMemory`).
 */
export interface SessionMemory<T> {
  get(session: string, key: string): T | undefined;
  set(session: string, key: string, value: T): void;
  forget(session: string): void;
}

const memories = new Set<SessionMemory<unknown>>();

/** A memory of values by chat and key. The same key in another chat is a different entry. */
export function createSessionMemory<T>(): SessionMemory<T> {
  const bySession = new Map<string, Map<string, T>>();
  const memory: SessionMemory<T> = {
    get: (session, key) => bySession.get(session)?.get(key),
    set: (session, key, value) => {
      const entries = bySession.get(session) ?? new Map<string, T>();
      entries.set(key, value);
      bySession.set(session, entries);
    },
    forget: session => { bySession.delete(session); },
  };
  memories.add(memory as SessionMemory<unknown>);
  return memory;
}

/** A chat was deleted: nothing remembered about it stays. */
export function forgetSessionMemory(session: string): void {
  for (const memory of memories) memory.forget(session);
}
