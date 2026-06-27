import type { SessionSearchHit } from '@flexcrew/core/types/session.js';

export interface ContentMatch<T> { session: T; snippet: string }

export interface SearchResults<T> {
  /** Chats whose title matches, in the given order. */
  titleMatches: T[];
  /** Chats whose conversation text matches (and whose title does not), with an excerpt. */
  contentMatches: Array<ContentMatch<T>>;
}

/**
 * Combines instant title matching with asynchronous content hits, restricted to the chats in
 * `sessions` (the current mode's list) and de-duplicated so a chat appears once.
 */
export function mergeSearchResults<T extends { name: string }>(
  sessions: T[],
  titleOf: (session: T) => string,
  query: string,
  hits: SessionSearchHit[],
): SearchResults<T> {
  const q = query.trim().toLowerCase();
  if (!q) return { titleMatches: [], contentMatches: [] };
  const titleMatches = sessions.filter(session => titleOf(session).toLowerCase().includes(q));
  const titled = new Set(titleMatches.map(session => session.name));
  const byName = new Map(sessions.map(session => [session.name, session] as const));
  const contentMatches: Array<ContentMatch<T>> = [];
  for (const hit of hits) {
    const session = byName.get(hit.name);
    if (session && !titled.has(hit.name)) contentMatches.push({ session, snippet: hit.snippet });
  }
  return { titleMatches, contentMatches };
}
