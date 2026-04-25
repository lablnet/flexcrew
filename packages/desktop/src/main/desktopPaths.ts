import * as fs from 'fs';
import * as path from 'path';
import { getAgentbuildHome } from '@agentbuild/core/paths/agentbuildPaths.js';

/** Fixed desktop app data root — session history and metadata (not CLI cwd). */
export function getDesktopAppRoot(): string {
  const dir = path.join(getAgentbuildHome(), 'desktop', 'app');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}