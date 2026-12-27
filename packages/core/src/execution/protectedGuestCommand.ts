import * as path from 'node:path';
import { shellQuote } from '../utils/shellQuote.js';

/**
 * Where the protected folders inside a shared workspace appear in the guest. Roots are host paths
 * (`H:\proj\.flexcrew\skills` on Windows) and the guest is Linux, so each one is taken relative to
 * the host workspace and joined onto the guest workspace with POSIX separators. Roots outside the
 * workspace are not shared, so there is nothing to hide.
 *
 * @param hostPath The host's path rules; only tests pass another system's.
 */
export function guestMaskPaths(roots: readonly string[], hostWorkspace: string, guestWorkspace: string, hostPath: typeof path.posix = path): string[] {
  return roots.flatMap(root => {
    const relative = hostPath.relative(hostWorkspace, root);
    const inside = relative && relative !== '..' && !relative.startsWith(`..${hostPath.sep}`) && !hostPath.isAbsolute(relative);
    return inside ? [path.posix.join(guestWorkspace, ...relative.split(hostPath.sep))] : [];
  });
}

/**
 * For guests without built-in isolation: a mount namespace hides `maskPaths` (guest paths, from
 * `guestMaskPaths`) behind empty read-only folders, then drops the right to mount before running
 * `command`.
 */
export function protectedGuestCommand(command: string, maskPaths: readonly string[]): string {
  const setup = [
    'set -eu', 'mount --make-rprivate /',
    ...maskPaths.map(root => `if [ -e ${shellQuote(root)} ]; then mount -t tmpfs -o ro,nosuid,nodev,noexec tmpfs ${shellQuote(root)}; fi`),
    `exec setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs sh -c ${shellQuote(command)}`,
  ].join('\n');
  return `unshare --mount --pid --fork --mount-proc -- sh -c ${shellQuote(setup)}`;
}
