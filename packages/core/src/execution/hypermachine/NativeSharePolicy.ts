import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { VmSharedDirectory } from '../../types/hypermachine.js';

/** Reject broad, missing and symlinked exports before invoking a privileged guest mount helper. */
export function validateNativeShares(shares: VmSharedDirectory[]): void {
  if (shares.length > 16) throw new Error('At most 16 explicit native shares are permitted.');
  const home = fs.realpathSync(os.homedir()); const tags = new Set<string>(); const guests: string[] = [];
  for (const share of shares) {
    const canonical = fs.realpathSync(share.hostPath);
    const relativeHome = path.relative(canonical, home);
    if (canonical !== share.hostPath || !fs.statSync(canonical).isDirectory() || canonical === path.parse(canonical).root || canonical === home ||
      (['home', 'users'].includes(path.basename(path.dirname(home)).toLowerCase()) && path.dirname(canonical) === path.dirname(home)) ||
      (relativeHome !== '..' && !relativeHome.startsWith(`..${path.sep}`) && !path.isAbsolute(relativeHome)) || /[,\r\n\x00]/.test(canonical)) throw new Error('Native exports must be specific canonical directories, never a filesystem root or home ancestor.');
    const guest = share.guestPath;
    if (!/^[A-Za-z0-9_-]{1,31}$/.test(share.tag) || tags.has(share.tag) || typeof share.readOnly !== 'boolean' || !guest || !guest.startsWith('/') || path.posix.normalize(guest) !== guest ||
      ['/', '/tmp', '/mnt', '/mnt/flexcrew'].includes(guest) || /^\/(proc|sys|dev|run|etc|usr|bin|sbin|lib|opt)(\/|$)/.test(guest) || /[\x00\r\n\\]/.test(guest) ||
      guests.some(other => guest === other || guest.startsWith(`${other}/`) || other.startsWith(`${guest}/`))) throw new Error('Invalid, duplicate or overlapping guest share.');
    tags.add(share.tag); guests.push(guest);
  }
}

