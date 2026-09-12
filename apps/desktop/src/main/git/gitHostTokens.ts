/**
 * Access tokens for hosts that have no command-line sign-in (Bitbucket Cloud). The secret lives in
 * the OS-encrypted credential store, through the same vault and index file format as saved SSH
 * passwords; it is saved only from the user's own click, read only by the adapter that calls the
 * host, and never returned to the renderer.
 */
import { RemotePasswordError, createRemotePasswords, type PasswordVault } from '../remote/remotePasswords.js';

export type TokenKind = 'bitbucket-cloud' | 'bitbucket-server';

export function parseTokenKind(value: unknown): TokenKind {
  if (value === 'bitbucket-cloud' || value === 'bitbucket-server') return value;
  throw new RemotePasswordError('This kind of server does not use an access token.');
}

/**
 * Where a token is kept. A Bitbucket Server token belongs to one server (its host name), so a token
 * saved for one server is never sent to another; Bitbucket Cloud has one address.
 */
export function tokenKey(kind: TokenKind, host: unknown): string {
  if (kind === 'bitbucket-cloud') return kind;
  if (typeof host !== 'string' || !/^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(host)) throw new RemotePasswordError('The server\'s address is needed to save its token.');
  return `${kind}:${host.toLowerCase()}`;
}

/** A token as one header value: no spaces, line breaks or null characters. Throws a message the user can read. */
export function validateToken(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new RemotePasswordError('Paste the access token.');
  const token = value.trim();
  if (token.length > 1024) throw new RemotePasswordError('That is too long for an access token.');
  if (/[\s\0]/.test(token)) throw new RemotePasswordError('An access token has no spaces or line breaks.');
  return token;
}

export function createGitHostTokens(deps: { file: string; vault: PasswordVault; env?: () => NodeJS.ProcessEnv }) {
  const store = createRemotePasswords({ file: deps.file, vault: deps.vault });
  // The server's address comes from a repository's remote URL, so a token in the environment is sent only to the
  // server the user named next to it (`BITBUCKET_SERVER_HOST`), never to whatever host a cloned repository points at.
  const environment = (kind: TokenKind, host?: string): string | undefined => {
    const env = deps.env?.() ?? process.env;
    if (kind !== 'bitbucket-server') return env.BITBUCKET_ACCESS_TOKEN;
    const confirmed = env.BITBUCKET_SERVER_HOST?.trim().toLowerCase();
    return confirmed && host && host.toLowerCase() === confirmed ? env.BITBUCKET_SERVER_TOKEN : undefined;
  };
  return {
    available: () => store.available(),
    /** The token saved for this server, else the environment variable for that kind of server. */
    get: (kind: TokenKind, host?: string): string | undefined => {
      let key: string;
      try { key = tokenKey(kind, host); } catch { return environment(kind, host) || undefined; }
      return store.get(key) ?? (environment(kind, host) || undefined);
    },
    /** Whether a token is saved in the app for this server (not just in the environment). */
    saved: (kind: TokenKind, host?: string): boolean => {
      try { return store.ids().includes(tokenKey(kind, host)); } catch { return false; }
    },
    set: (kind: TokenKind, host: unknown, token: unknown): void => store.set(tokenKey(kind, host), validateToken(token)),
    forget: (kind: TokenKind, host: unknown): void => store.forget(tokenKey(kind, host)),
  };
}
