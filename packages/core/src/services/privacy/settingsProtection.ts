import path from 'node:path';
import { realpathSync } from 'node:fs';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

/** Agent execution may not rewrite the policy which governs its next launch. Host Settings IPC remains the writer. */
export function privateSettingsRoot(): string { return path.join(getFlexCrewHome(), 'settings'); }

export function privateSettingsRoots(): string[] {
  const root = privateSettingsRoot();
  try { return [...new Set([root, realpathSync(root)])]; } catch { return [root]; }
}
