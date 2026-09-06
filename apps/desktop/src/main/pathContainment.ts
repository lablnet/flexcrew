import * as fs from 'node:fs';
import * as path from 'node:path';

/** Whether something (a link included, even a broken one) is at `target`. Only "not there" counts as missing. */
function entryExists(target: string): boolean {
  try {
    fs.lstatSync(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/**
 * The real path of `target`, or of its nearest existing parent with the missing rest appended (a folder that will be created).
 * A broken link is an entry, not a missing name, so resolving it throws and the caller treats it as outside.
 */
function realPathOrParent(target: string): string {
  const missing: string[] = [];
  let current = path.resolve(target);
  while (!entryExists(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    missing.unshift(path.basename(current));
    current = parent;
  }
  return path.join(fs.realpathSync(current), ...missing);
}

/**
 * Whether `target` is `base` or inside it after symlinks are resolved on both sides, so a link inside
 * the folder that points elsewhere does not count as inside. Anything that cannot be resolved is outside.
 */
export function isInsideFolder(base: string, target: string): boolean {
  try {
    const realBase = fs.realpathSync(path.resolve(base));
    const relative = path.relative(realBase, realPathOrParent(target));
    return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  } catch {
    return false;
  }
}
