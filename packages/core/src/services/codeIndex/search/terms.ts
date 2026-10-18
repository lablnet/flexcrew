/**
 * How names and queries are compared. Everything here is pure and has no Node imports, so the
 * store, the in-memory reference and the ranker all agree on what "contains" means.
 */

const NOT_WORD = /[^\p{L}\p{N}]+/gu;
const MAX_TERMS = 8;

/** Lower-case letters and digits only: `pause_queue`, `PauseQueue` and `pauseQueue` are all `pausequeue`. */
export function squash(text: string): string {
  return text.toLowerCase().replace(NOT_WORD, '');
}

/** Lower-case words separated by single spaces, for paths: a term never spans two path segments. */
export function wordsKey(text: string): string {
  return text.toLowerCase().replace(NOT_WORD, ' ').trim();
}

/**
 * The words an identifier is made of, lower-case: `pauseQueue`, `PauseQueue` and `pause_queue`
 * give `pause`, `queue`; `HTTPServer` gives `http`, `server`. Digits stay with the letters
 * before them (`utf8`, `sha256`), so they are not words of their own.
 */
export function subwords(identifier: string): string[] {
  return identifier
    .split(NOT_WORD)
    .flatMap(chunk => chunk
      .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
      .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
      .split(' '))
    .map(word => word.toLowerCase())
    .filter(Boolean);
}

/**
 * The terms of a search: the words of the query as typed (separated by spaces), each reduced to
 * lower-case letters and digits, without repeats, at most eight. A name written in any style is
 * one term, and it must appear whole: `pauseQueue` and `pause_queue` both find `PauseQueue`
 * and `pause_queue`, and neither finds a symbol that merely has `pause` in its name and `queue`
 * in its folder. Spaces say the words may be anywhere: `pause queue` finds both of them.
 */
export function queryTerms(query: string): string[] {
  return [...new Set(query.split(/\s+/).map(squash).filter(Boolean))].slice(0, MAX_TERMS);
}
