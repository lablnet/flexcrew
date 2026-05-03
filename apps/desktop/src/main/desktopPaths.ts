import * as fs from 'fs';
import * as path from 'path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';

/** Fixed desktop app data root — session history and metadata (not CLI cwd). */
export function getDesktopAppRoot(): string {
  const dir = path.join(getFlexCrewHome(), 'desktop', 'app');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}