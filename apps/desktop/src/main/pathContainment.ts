import * as fs from 'node:fs';
import * as path from 'node:path';

/** The real path of `target`, or of its nearest existing parent with the missing rest appended (a folder that will be created). */
function realPathOrParent(target: string): string {
  const missing: string[] = [];
  let current = path.resolve(target);
  while (!fs.existsSync(current)) {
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
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  } catch {
    return false;
  }
}
