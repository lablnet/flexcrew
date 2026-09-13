import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

/** A private folder (mode 0700) for ssh control sockets, so one connection serves many commands. Short on purpose: socket paths have a length limit. */
export function remoteControlDir(): string | undefined {
  if (process.platform === 'win32') return undefined;
  try {
    const dir = path.join(getFlexCrewHome(), 'ssh');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700);
    // `%C` is a hash, but the home path itself may be long; fall back to none rather than fail.
    return dir.length < 60 ? dir : undefined;
  } catch {
    return undefined;
  }
}
