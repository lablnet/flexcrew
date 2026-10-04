/**
 * Which specialist the Specialists pane shows, per chat, while the app is open. A card in the
 * transcript and a row in the panel set it; the pane reads it. Kept outside React so those three
 * places need no shared parent state.
 */
import { createSessionMemory } from './sessionMemory.js';

const chosen = createSessionMemory<string>();
const listeners = new Set<() => void>();
const KEY = 'subagent';

export function chosenSubagent(session: string): string | undefined {
  return chosen.get(session, KEY);
}

export function chooseSubagent(session: string, id: string): void {
  if (chosen.get(session, KEY) === id) return;
  chosen.set(session, KEY, id);
  for (const listener of listeners) listener();
}

export function subscribeSubagentChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
