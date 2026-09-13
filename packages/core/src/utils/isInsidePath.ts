import type * as nodePath from 'node:path';

/**
 * Whether `candidate` is inside `root` by the path rules given (`path`, `path.posix` or a remote machine's).
 * The one copy of this rule: a name that merely starts with two dots (`..foo`) is inside, and `root` itself is
 * inside only when `allowEqual` is set. Both paths should already be resolved (symlinks included) by the caller.
 */
export function isInsidePath(pathApi: Pick<typeof nodePath, 'relative' | 'isAbsolute' | 'sep'>, root: string, candidate: string, options: { allowEqual?: boolean } = {}): boolean {
  const relative = pathApi.relative(root, candidate);
  if (relative === '') return options.allowEqual === true;
  return relative !== '..' && !relative.startsWith(`..${pathApi.sep}`) && !pathApi.isAbsolute(relative);
}
