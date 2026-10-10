import type { ChatMessage } from '../../../shared/types.js';

function resultKey(message: ChatMessage): string {
  return JSON.stringify([message.role, message.kind, message.meta, message.content]);
}

/** Reconcile a running turn only after its own user message reaches persisted history. */
export function mergeLiveMessages(persisted: ChatMessage[], live: ChatMessage[]): ChatMessage[] {
  if (!live.length) return persisted;
  const liveUserIndex = live.findIndex((message) => message.role === 'user');
  const user = live[liveUserIndex];
  if (!user) return [...persisted, ...live];

  const persistedIndex = persisted.findLastIndex((message) =>
    message.role === 'user' && message.id === user.id,
  );
  if (persistedIndex === -1) return [...persisted, ...live];

  const saved = new Map<string, number>();
  for (const message of persisted.slice(persistedIndex + 1)) {
    const key = resultKey(message);
    saved.set(key, (saved.get(key) ?? 0) + 1);
  }
  const remaining = live.slice(liveUserIndex + 1).filter((message) => {
    const key = resultKey(message);
    const count = saved.get(key) ?? 0;
    if (!count) return true;
    saved.set(key, count - 1);
    return false;
  });
  // Events published before the prompt still belong before it after reconciliation.
  const persistedIds = new Set(persisted.map((message) => message.id));
  const leading = live.slice(0, liveUserIndex).filter((message) => !persistedIds.has(message.id));
  return [...persisted.slice(0, persistedIndex), ...leading, ...persisted.slice(persistedIndex), ...remaining];
}

/**
 * The live items of a turn after a window that just opened the chat was given what the turn had
 * shown so far: those first, then whatever arrived since, each item once (by id).
 *
 * @param earlier What the turn showed before this window was watching
 * @param current What this window has received as events
 */
export function joinLiveItems(earlier: readonly ChatMessage[], current: readonly ChatMessage[]): ChatMessage[] {
  const known = new Set(earlier.map((message) => message.id));
  return [...earlier, ...current.filter((message) => !known.has(message.id))];
}
