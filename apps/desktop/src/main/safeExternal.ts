import { shell } from 'electron';
import { assertPrivateCapability } from '@flexcrew/core/services/privacy/runtime.js';

/** Addresses the operating system may be asked to open for the user: web pages and mail links, nothing else. */
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** Whether `url` is an address FlexCrew may hand to the system (no `file:`, `smb:`, app schemes or malformed text). */
export function isSafeExternalUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 4096) return false;
  try {
    return ALLOWED_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** File types the system would run rather than show: opening one from a workspace could start a program. */
const LAUNCHABLE = /\.(app|command|sh|bash|zsh|csh|bat|cmd|com|exe|msi|scr|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|lnk|url|reg|jar|dmg|pkg|appimage|desktop|scpt|workflow|action|terminal)$/i;

/** Whether the system would launch this file when it is opened (it is shown in its folder instead). */
export function isLaunchableFile(file: string): boolean {
  return LAUNCHABLE.test(file);
}

/** Open a web or mail address in the user's browser. Returns false, and opens nothing, for any other address. */
export async function openExternalSafe(url: unknown): Promise<boolean> {
  assertPrivateCapability('Opening an external browser or mail app');
  if (!isSafeExternalUrl(url)) return false;
  await shell.openExternal(url);
  return true;
}
