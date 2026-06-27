import type { SessionSearchHit } from '../../types/session.js';

export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 100;
export const DEFAULT_SEARCH_LIMIT = 50;
/** Rows pulled from the database per search before filtering; bounds the work per keystroke. */
export const SEARCH_ROW_CAP = 2000;

/** Trims a user query; returns null when it is too short or too long to search. */
export function normalizeSearchQuery(query: string | null | undefined): string | null {
  const q = (query ?? '').replace(/\s+/g, ' ').trim();
  return q.length >= MIN_SEARCH_LENGTH && q.length <= MAX_SEARCH_LENGTH ? q : null;
}

/**
 * The single word used to narrow rows in the database. A multi-word phrase can't be matched with
 * LIKE because stored text may separate the words with newlines or repeated spaces (JSON stores a
 * newline as the two characters `\n`), so narrowing uses the longest word and the exact phrase is
 * verified afterwards against whitespace-flattened text.
 */
export function narrowingTerm(query: string): string {
  return query.split(/\s+/).filter(Boolean).reduce((best, word) => (word.length > best.length ? word : best), '');
}

/** SQLite's LIKE and lower() only fold ASCII case, so non-ASCII terms need a JavaScript scan instead. */
export function hasNonAscii(value: string): boolean {
  return /[^\x00-\x7F]/.test(value);
}

/** Escapes LIKE wildcards so user input is matched literally (use with `ESCAPE '\\'`). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, ch => `\\${ch}`);
}

/**
 * Builds a LIKE pattern for the JSON text stored in `content_json`: the query is JSON-escaped
 * first (quotes, backslashes, newlines) so it matches how the text is actually stored.
 */
export function likePatternForJsonContent(query: string): string {
  const jsonEscaped = JSON.stringify(query).slice(1, -1);
  return `%${escapeLike(jsonEscaped)}%`;
}

/** Flattens message content (a string, or an array of text parts) into plain text. */
export function extractMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(part => (typeof part === 'string' ? part : part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
    .filter(Boolean)
    .join('\n');
}

/** A short single-line excerpt around the first case-insensitive match, or null when there is none. */
export function buildSnippet(text: string, query: string, radius = 40): string | null {
  const flat = text.replace(/\s+/g, ' ').trim();
  const index = flat.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(flat.length, index + query.length + radius);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

/**
 * Turns decoded message content into at most one hit per session, newest session first as given.
 * Matching is case-insensitive (full Unicode) and ignores differences in whitespace, so a phrase
 * matches across line breaks.
 */
export function collectSearchHitsFromContent(
  rows: Iterable<{ name: string; content: unknown }>,
  query: string,
  limit = DEFAULT_SEARCH_LIMIT,
): SessionSearchHit[] {
  const hits = new Map<string, SessionSearchHit>();
  for (const row of rows) {
    if (hits.size >= limit) break;
    if (hits.has(row.name)) continue;
    const snippet = buildSnippet(extractMessageText(row.content), query);
    if (snippet) hits.set(row.name, { name: row.name, snippet });
  }
  return [...hits.values()];
}

/**
 * Same as {@link collectSearchHitsFromContent} for database rows holding `content_json`.
 * Re-verifies each match against the decoded text, because LIKE also matches JSON syntax.
 * Rows that are not valid JSON are skipped.
 */
export function collectSearchHits(
  rows: Iterable<{ name: string; content_json: string }>,
  query: string,
  limit = DEFAULT_SEARCH_LIMIT,
): SessionSearchHit[] {
  function* decoded() {
    for (const row of rows) {
      try { yield { name: row.name, content: JSON.parse(row.content_json) as unknown }; } catch { /* skip corrupt row */ }
    }
  }
  return collectSearchHitsFromContent(decoded(), query, limit);
}
