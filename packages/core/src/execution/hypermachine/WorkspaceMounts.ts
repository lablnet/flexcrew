import * as path from 'node:path';
import { getProtectedSkillRoots } from '../../services/skills/SkillProtection.js';
import type { VmSharedDirectory } from '../../types/hypermachine.js';

/** Mask private skill trees even when the selected workspace is an ancestor of their host location. */
export function protectedShareMasks(shares: VmSharedDirectory[], roots: readonly string[] = getProtectedSkillRoots()): string[] {
  return shares.filter(share => !share.readOnly && share.guestPath).flatMap(share => roots.flatMap(root => {
    const relative = path.relative(share.hostPath, root);
    if (!relative) throw new Error('A protected skill directory cannot be shared as a writable workspace.');
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      const child = path.relative(root, share.hostPath);
      if (child !== '..' && !child.startsWith(`..${path.sep}`) && !path.isAbsolute(child)) throw new Error('A folder inside protected settings or skills cannot be shared as a writable workspace.');
      return [];
    }
    return [path.posix.join(share.guestPath!, ...relative.split(path.sep))];
  }));
}
