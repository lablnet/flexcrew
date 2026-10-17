/**
 * A pattern for a name written as a whole word: the characters before and after it are not
 * letters, digits, `_` or `$`. The name is escaped first, so it only ever matches itself and
 * cannot change the pattern (no regex injection, no catastrophic backtracking). This is the one
 * place that builds a pattern from a name; callers never concatenate one themselves.
 */
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

export function wholeWordPattern(name: string, flags = 'u'): RegExp {
  const escaped = name.replace(SPECIAL, '\\$&');
  // The name is escaped above, so the pattern cannot be altered by it.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(`(?<![\\p{L}\\p{N}_$])${escaped}(?![\\p{L}\\p{N}_$])`, flags.includes('u') ? flags : flags + 'u');
}
