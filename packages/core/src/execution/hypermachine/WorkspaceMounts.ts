import * as fs from 'node:fs';
import * as path from 'node:path';
import { getProtectedSkillRoots } from '../../services/skills/SkillProtection.js';
import type { VmSharedDirectory } from '../../types/hypermachine.js';

function canonicalPath(target: string): string {
  const resolved = path.resolve(target);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

/** Mask private skill and settings trees on all shared mounts, resolving symlinks first. */
export function protectedShareMasks(shares: VmSharedDirectory[], roots: readonly string[] = getProtectedSkillRoots()): string[] {
  const canonicalRoots = roots.map(canonicalPath);
  return shares.filter(share => share.guestPath).flatMap(share => {
    const hostPath = canonicalPath(share.hostPath);
    return canonicalRoots.flatMap(root => {
      const relative = path.relative(hostPath, root);
      if (!relative) {
        if (!share.readOnly) throw new Error('A protected skill directory cannot be shared as a writable workspace.');
        return [share.guestPath!];
      }
      if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        const child = path.relative(root, hostPath);
        if (child !== '..' && !child.startsWith(`..${path.sep}`) && !path.isAbsolute(child)) {
          if (!share.readOnly) throw new Error('A folder inside protected settings or skills cannot be shared as a writable workspace.');
          return [share.guestPath!];
        }
        return [];
      }
      return [path.posix.join(share.guestPath!, ...relative.split(path.sep))];
    });
  });
}
