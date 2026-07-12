/**
 * Pure naming rules for worktree branches. No Node imports: Settings (and so the renderer) uses
 * these to validate the branch prefix.
 */

export const DEFAULT_BRANCH_PREFIX = 'flexcrew';

const MAX_SLUG_CHARS = 60;

/** A chat name (or any title) as a short, safe path and branch segment. */
export function worktreeSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    // Git refuses ".." and a trailing ".lock" or "." in a ref segment; a leading dot hides folders.
    .replace(/\.{2,}/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '')
    .replace(/\.lock$/i, '')
    .slice(0, MAX_SLUG_CHARS)
    .replace(/[-.]+$/g, '');
  return slug || 'chat';
}

/**
 * Whether `prefix` may start a branch name (the "Branch prefix" setting): one or more segments of
 * letters, digits, `.`, `_` and `-`, separated by `/`, none starting with a dot or dash.
 */
export function isValidBranchPrefix(prefix: unknown): prefix is string {
  if (typeof prefix !== 'string' || !prefix || prefix.length > 60) return false;
  return prefix.split('/').every(segment =>
    /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(segment) && !segment.includes('..') && !segment.endsWith('.') && !segment.toLowerCase().endsWith('.lock'));
}

export function worktreeBranch(prefix: string | undefined, slug: string): string {
  return `${isValidBranchPrefix(prefix) ? prefix : DEFAULT_BRANCH_PREFIX}/${slug}`;
}
