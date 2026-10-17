import type { PreferencesInput } from '@flexcrew/core/services/settings/preferences.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';

/** How long the rail dialog waits for the app to relaunch before telling the user it did not. */
export const RESTART_WAIT_MS = 20_000;

/** The save request for "turn private mode off": every other saved preference stays as it is. */
export function privateModeOffInput(preferences: SettingsSnapshot['preferences'], revision: number): PreferencesInput {
  return { ...preferences, privateMode: false, revision };
}
