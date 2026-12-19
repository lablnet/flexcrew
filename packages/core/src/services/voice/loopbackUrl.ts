/**
 * The address of a speech server on this computer (a whisper.cpp or faster-whisper server).
 * Only a literal loopback address passes (127.0.0.0/8 or ::1): a name such as "localhost" can be
 * pointed elsewhere, and anything else would send the user's voice off the computer. No user
 * name or password, no query and no fragment. Pure; no Node imports, the renderer uses it too.
 */

/** Why `raw` is not a usable local speech server address, or null when it is. */
export function loopbackUrlProblem(raw: string): string | null {
  const text = raw.trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return 'Enter an address such as http://127.0.0.1:8080/v1';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'The address must start with http:// or https://';
  if (url.username || url.password) return 'The address must not contain a user name or password';
  if (url.search || url.hash) return 'The address must not contain ? or #';
  if (!isLoopbackHost(url.hostname)) return 'The server must listen on 127.0.0.1 (this computer only), not a name or another address';
  return null;
}

/** The address without a trailing slash, or null when it is not a local speech server address. */
export function loopbackSpeechUrl(raw: string): string | null {
  return loopbackUrlProblem(raw) ? null : new URL(raw.trim()).toString().replace(/\/+$/, '');
}

function isLoopbackHost(host: string): boolean {
  if (host === '[::1]') return true;
  const parts = host.split('.');
  // The URL parser has already turned short and hex forms ("127.1", "0x7f.1") into four decimals.
  return parts.length === 4 && parts[0] === '127' && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
