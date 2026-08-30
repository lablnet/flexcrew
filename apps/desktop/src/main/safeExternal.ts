import { shell } from 'electron';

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

/** Open a web or mail address in the user's browser. Returns false, and opens nothing, for any other address. */
export async function openExternalSafe(url: unknown): Promise<boolean> {
  if (!isSafeExternalUrl(url)) return false;
  await shell.openExternal(url);
  return true;
}
