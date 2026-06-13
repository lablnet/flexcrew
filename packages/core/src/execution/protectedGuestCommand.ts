import * as path from 'node:path';
import { getProtectedSkillRoots } from '../services/skills/SkillProtection.js';
import { shellQuote } from '../utils/shellQuote.js';

/** A guest mount namespace masks private workspace subtrees before dropping mount capabilities. */
export function protectedGuestCommand(command: string, workspace: string): string {
  const roots = getProtectedSkillRoots().filter(root => {
    const relative = path.relative(workspace, root);
    return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  });
  const setup = [
    'set -eu', 'mount --make-rprivate /',
    ...roots.map(root => `if [ -e ${shellQuote(root)} ]; then mount -t tmpfs -o ro,nosuid,nodev,noexec tmpfs ${shellQuote(root)}; fi`),
    `exec setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs sh -c ${shellQuote(command)}`,
  ].join('\n');
  return `unshare --mount --pid --fork --mount-proc -- sh -c ${shellQuote(setup)}`;
}
