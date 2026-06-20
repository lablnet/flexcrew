import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { VmSharedDirectory } from '../../types/hypermachine.js';

const MAX_SHARES = 16;
const RESERVED_GUEST_PATHS = ['/', '/tmp', '/mnt', '/mnt/flexcrew'];
const SYSTEM_GUEST_TREES = /^\/(proc|sys|dev|run|etc|usr|bin|sbin|lib|opt)(\/|$)/;

/** True when `inner` is `outer` or lies beneath it. */
function isWithin(outer: string, inner: string, lib: typeof path.posix = path): boolean {
  const relative = lib.relative(outer, inner);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${lib.sep}`) && !lib.isAbsolute(relative));
}

/** Why a host directory may not be exported, or undefined when acceptable. */
function hostPathProblem(share: VmSharedDirectory, home: string): string | undefined {
  // `.native` keeps the on-disk casing, so a valid path on a case-insensitive volume is not rejected for case alone.
  const canonical = fs.realpathSync.native(share.hostPath);
  if (canonical !== share.hostPath) return 'the path must already be canonical (no symlinks or alternate spellings)';
  if (!fs.statSync(canonical).isDirectory()) return 'the path is not a directory';
  if (canonical === path.parse(canonical).root) return 'a filesystem root cannot be exported';
  if (canonical === home) return 'the home directory cannot be exported';
  const parent = path.dirname(home);
  if (['home', 'users'].includes(path.basename(parent).toLowerCase()) && path.dirname(canonical) === parent) return 'another user\'s home directory cannot be exported';
  if (isWithin(canonical, home)) return 'an ancestor of the home directory cannot be exported';
  if (/[,\r\n\x00]/.test(canonical)) return 'the path contains a hypervisor option delimiter';
  return undefined;
}

/** Why a guest mount point is unacceptable, or undefined. `others` are the previously accepted guest paths. */
function guestPathProblem(share: VmSharedDirectory, tags: Set<string>, others: string[]): string | undefined {
  const guest = share.guestPath;
  if (!/^[A-Za-z0-9_-]{1,31}$/.test(share.tag)) return 'the tag must be 1-31 letters, digits, "_" or "-"';
  if (tags.has(share.tag)) return 'duplicate tag';
  if (typeof share.readOnly !== 'boolean') return 'the access mode must be explicit';
  if (!guest || !guest.startsWith('/') || path.posix.normalize(guest) !== guest || (guest.length > 1 && guest.endsWith('/')) || /[\x00\r\n\\]/.test(guest)) return 'the guest path must be a normalised absolute POSIX path';
  if (RESERVED_GUEST_PATHS.includes(guest) || SYSTEM_GUEST_TREES.test(guest)) return 'the guest path would hide system directories';
  if (others.some(other => isWithin(other, guest, path.posix) || isWithin(guest, other, path.posix))) return 'overlapping guest paths are not permitted';
  return undefined;
}

/** Reject broad, missing and symlinked exports before invoking a privileged guest mount helper. */
export function validateNativeShares(shares: VmSharedDirectory[]): void {
  if (shares.length > MAX_SHARES) throw new Error(`At most ${MAX_SHARES} explicit native shares are permitted.`);
  const home = fs.realpathSync.native(os.homedir());
  const tags = new Set<string>();
  const guests: string[] = [];
  for (const share of shares) {
    const hostProblem = hostPathProblem(share, home);
    if (hostProblem) throw new Error(`Native exports must be specific canonical directories, never a filesystem root or home ancestor: ${hostProblem}.`);
    const guestProblem = guestPathProblem(share, tags, guests);
    if (guestProblem) throw new Error(`Invalid guest share "${share.tag}": ${guestProblem}.`);
    tags.add(share.tag);
    guests.push(share.guestPath!); // guestPathProblem has already rejected a missing path
  }
}
