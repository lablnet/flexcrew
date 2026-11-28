/**
 * Unicode word rules as the reference grammar's regular expressions read
 * them. JavaScript's `\b`, `\w` and `\s` are ASCII-only or differ, so
 * patterns that match words in any language build on these instead.
 */

/** A word character: any letter or number, or `_`. Combining marks are not word characters. */
export const WORD_CHAR = '[\\p{L}\\p{N}_]';

/** Unicode whitespace, including the separators U+001C–U+001F and U+0085; not U+FEFF. */
export const SPACE_CHAR = '[\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';

/**
 * `alternatives` as whole words: not preceded or followed by a word
 * character. Each alternative must start and end with a word character.
 */
export function wordsPattern(alternatives: string): string {
  return `(?<!${WORD_CHAR})(?:${alternatives})(?!${WORD_CHAR})`;
}

/** `wordsPattern` compiled, Unicode-aware and case-insensitive by default. */
export function wordsRegExp(alternatives: string, flags = 'iu'): RegExp {
  return new RegExp(wordsPattern(alternatives), flags);
}
