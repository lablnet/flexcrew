import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { desktopSettings } from '../settings/settingsService.js';
import { createGitHostTokens } from './gitHostTokens.js';

/** The app's saved host tokens (Electron-backed vault). */
export const gitHostTokens = createGitHostTokens({ file: join(getFlexCrewHome(), 'git-host-tokens.json'), vault: desktopSettings.credentialVault() });
