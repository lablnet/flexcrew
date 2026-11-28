/**
 * Rules for addresses given to `open`.
 *
 * Plain names (an app, a folder) are resolved by the client and are not
 * checked here. Anything with a scheme must be an http(s) link or a plain
 * mailto draft. No DNS, network call or app lookup happens.
 */

import { isPrintable } from './text.js';

export const OPEN_SCHEME_REFUSED = 'open_scheme_refused: use an HTTP or HTTPS link or a mailto draft';
export const OPEN_INVALID_URL = 'open_invalid_url: check the address and encode spaces as %20';

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const UNSAFE_CHARS = /[\s\\"<>]|%(?![0-9a-fA-F]{2})/u;
const MAILTO_ADDRESS = /^[^@/:,;?&%]+@[\p{L}\p{N}_.-]+$/u;
const MAILTO_FIELDS: ReadonlySet<string> = new Set(['subject', 'body']);

/** True when `name` starts with a URL scheme (`https:`, `mailto:`, `file:` ...). */
export function hasScheme(name: string): boolean {
  return SCHEME.test(name);
}

/** Decode %XX escapes as UTF-8, replacing invalid sequences rather than failing. */
export function percentDecode(text: string): string {
  const bytes: number[] = [];
  let out = '';
  const flush = () => {
    if (bytes.length > 0) {
      out += new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
      bytes.length = 0;
    }
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '%' && /^[0-9a-fA-F]{2}$/.test(text.slice(i + 1, i + 3))) {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
      continue;
    }
    flush();
    out += text[i];
  }
  flush();
  return out;
}

/** Null when the open target is acceptable, otherwise the refusal text. */
export function openTargetError(target: string): string | null {
  const name = target.trim();
  if (!hasScheme(name)) return null;
  const scheme = name.slice(0, name.indexOf(':')).toLowerCase();
  if (scheme !== 'http' && scheme !== 'https' && scheme !== 'mailto') return OPEN_SCHEME_REFUSED;
  if (UNSAFE_CHARS.test(name) || !isPrintable(percentDecode(name))) return OPEN_INVALID_URL;
  const valid = scheme === 'mailto' ? isPlainMailDraft(name) : isWebLink(name.slice(scheme.length + 1));
  return valid ? null : OPEN_INVALID_URL;
}

/** Only an address plus subject/body fields; never other mail-client options. */
function isPlainMailDraft(name: string): boolean {
  const rest = name.slice('mailto:'.length);
  if (rest.startsWith('//') || name.includes('#')) return false;
  const queryAt = rest.indexOf('?');
  const address = queryAt === -1 ? rest : rest.slice(0, queryAt);
  const query = queryAt === -1 ? '' : rest.slice(queryAt + 1);
  if (!MAILTO_ADDRESS.test(address)) return false;
  if (!query) return true;
  return query.split('&').every((field) => {
    const eq = field.indexOf('=');
    return eq !== -1 && MAILTO_FIELDS.has(field.slice(0, eq).toLowerCase());
  });
}

/** An http(s) link with a host, no credentials and a usable port. */
function isWebLink(afterScheme: string): boolean {
  if (!afterScheme.startsWith('//')) return false;
  const authorityEnd = afterScheme.slice(2).search(/[/?#]/);
  const netloc = authorityEnd === -1 ? afterScheme.slice(2) : afterScheme.slice(2, 2 + authorityEnd);
  if (!netloc || netloc.includes('@') || netloc.includes('%') || netloc.endsWith(':')) return false;
  const parsed = splitHostPort(netloc);
  if (!parsed || !parsed.host) return false;
  return parsed.port === undefined || (parsed.port > 0 && parsed.port <= 65535);
}

function splitHostPort(netloc: string): { host: string; port?: number } | null {
  if (netloc.startsWith('[')) {
    const close = netloc.indexOf(']');
    if (close === -1) return null;
    const tail = netloc.slice(close + 1);
    if (tail && !tail.startsWith(':')) return null;
    return withPort(netloc.slice(1, close), tail ? tail.slice(1) : undefined);
  }
  if (netloc.includes(']')) return null;
  const colon = netloc.lastIndexOf(':');
  return colon === -1 ? { host: netloc } : withPort(netloc.slice(0, colon), netloc.slice(colon + 1));
}

function withPort(host: string, port: string | undefined): { host: string; port?: number } | null {
  if (port === undefined || port === '') return { host };
  if (!/^[0-9]+$/.test(port)) return null;
  return { host, port: Number(port) };
}
