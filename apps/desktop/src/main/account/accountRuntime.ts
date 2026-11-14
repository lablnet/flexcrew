import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { DesktopSignIn, isSecureAddress } from '@flexcrew/core/services/sync/desktopSignIn.js';
import { hostname } from 'node:os';
import { desktopSettings } from '../settings/settingsService.js';
import { openExternalSafe } from '../safeExternal.js';
import { sendToPrimaryWindow } from '../windowRegistry.js';
import { createAccountHost } from './accountHost.js';

/** The web app and API this build signs in to. Unset means sign-in is not offered (the UI says so). */
function address(name: string): string | null {
  const value = process.env[name]?.trim().replace(/\/+$/, '');
  if (!value) return null;
  // The token and the sign-in secret travel to these addresses, so a plain-http one that is not this computer is not used.
  if (!isSecureAddress(value)) { console.warn(`${name} must be an https address (or http on this computer); sign-in is not offered.`); return null; }
  return value;
}

const webUrl = address('FLEXCREW_WEB_URL');
export const accountApiUrl = address('FLEXCREW_API_URL');
const apiUrl = accountApiUrl;

const listeners = new Set<(signedIn: boolean) => void>();
/** Called whenever the account state changes (sign-in, sign-out). */
export function onAccountChanged(listener: (signedIn: boolean) => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }

/** The one account of this app. Created once; the sync client reads its token through `account.token()`. */
export const account = createAccountHost({
  file: join(getFlexCrewHome(), 'account.json'),
  vault: desktopSettings.credentialVault(),
  signIn: webUrl && apiUrl ? new DesktopSignIn({
    webUrl,
    deviceName: `FlexCrew on ${hostname()}`.slice(0, 100),
    exchange: async (code, verifier, deviceName) => {
      const response = await fetch(`${apiUrl}/api/desktop-auth/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier, deviceName }) });
      const body = await response.json().catch(() => ({})) as { token?: string; expiresAt?: string; error?: { message?: string } };
      if (!response.ok || !body.token || !body.expiresAt) throw new Error(body.error?.message ?? 'Sign-in failed. Start again from the app.');
      return { token: body.token, expiresAt: body.expiresAt };
    },
  }) : null,
  apiUrl,
  openBrowser: openExternalSafe,
  changed: (state) => { sendToPrimaryWindow('account:changed', state); for (const l of listeners) l(state.signedIn); },
});
