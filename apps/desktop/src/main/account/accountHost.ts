/**
 * The user's FlexCrew account on this computer, signed in through the browser ("Continue in browser").
 * The device token lives in the OS-encrypted credential vault; only the non-secret facts (email, when) are kept in a
 * small file. The token is never returned to the renderer: only the sync client in the main process reads it.
 */
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AccountState } from '../../shared/types/account.js';
import { DesktopSignIn, type DesktopToken } from '@flexcrew/core/services/sync/desktopSignIn.js';

export interface AccountVault {
  available(): boolean;
  put(secret: string, sessionOnly: boolean): string;
  get(id?: string): string | undefined;
  remove(id?: string): void;
}

export type { AccountState };

interface Saved { credentialId: string; email: string | null; expiresAt: string }

export interface AccountHostDeps {
  file: string;
  vault: AccountVault;
  /** `null` when the build knows no web/API address: sign-in is then not offered. */
  signIn: DesktopSignIn | null;
  apiUrl: string | null;
  openBrowser(url: string): Promise<boolean>;
  fetch?: typeof fetch;
  /** Tell windows the state changed. */
  changed(state: AccountState): void;
  now?: () => number;
}

export function createAccountHost(deps: AccountHostDeps) {
  const http = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  let error: string | null = null;

  const read = (): Saved | null => {
    try {
      const v: unknown = JSON.parse(readFileSync(deps.file, 'utf8'));
      if (!v || typeof v !== 'object') return null;
      const o = v as Partial<Saved>;
      return typeof o.credentialId === 'string' && typeof o.expiresAt === 'string' ? { credentialId: o.credentialId, email: typeof o.email === 'string' ? o.email : null, expiresAt: o.expiresAt } : null;
    } catch { return null; }
  };
  const write = (saved: Saved | null): void => {
    mkdirSync(dirname(deps.file), { recursive: true });
    const temp = `${deps.file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(saved ?? {}), { mode: 0o600 });
    renameSync(temp, deps.file);
  };
  /** The token if it is saved, readable and not past its date; otherwise the account counts as signed out. */
  const liveToken = (): string | undefined => {
    const saved = read();
    if (!saved || Date.parse(saved.expiresAt) <= now()) return undefined;
    return deps.vault.get(saved.credentialId) || undefined;
  };

  const state = (): AccountState => ({
    configured: !!deps.signIn && !!deps.apiUrl,
    canStoreToken: deps.vault.available(),
    signedIn: !!liveToken(),
    email: liveToken() ? read()?.email ?? null : null,
    waiting: deps.signIn?.waiting ?? false,
    error,
  });
  const publish = (): AccountState => { const s = state(); deps.changed(s); return s; };

  async function emailFor(token: string): Promise<string | null> {
    try {
      const response = await http(`${deps.apiUrl}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } });
      if (!response.ok) return null;
      const body = await response.json() as { email?: unknown };
      return typeof body.email === 'string' ? body.email : null;
    } catch { return null; }
  }

  function keep(token: DesktopToken, email: string | null): void {
    const previous = read();
    const id = deps.vault.put(token.token, false);
    write({ credentialId: id, email, expiresAt: token.expiresAt });
    if (previous) deps.vault.remove(previous.credentialId);
  }

  return {
    state,

    /** Opens the browser for "Continue in browser". */
    async start(): Promise<AccountState> {
      error = null;
      if (!deps.signIn || !deps.apiUrl) { error = 'Sign-in is not set up in this build.'; return publish(); }
      if (!deps.vault.available()) { error = 'Your system keyring is not available, so the sign-in could not be kept safely.'; return publish(); }
      try {
        const opened = await deps.openBrowser(deps.signIn.begin());
        if (!opened) { deps.signIn.cancel(); error = 'The browser could not be opened.'; }
      } catch (e) { deps.signIn.cancel(); error = e instanceof Error ? e.message : 'Sign-in could not start.'; }
      return publish();
    },

    cancel(): AccountState { deps.signIn?.cancel(); error = null; return publish(); },

    /** The browser came back (`flexcrew://auth/callback`). True when it matched the sign-in this app started. */
    async complete(code: string, stateValue: string): Promise<boolean> {
      if (!deps.signIn) return false;
      const result = await deps.signIn.complete(code, stateValue);
      if (result.status === 'ignored') return false;
      if (result.status === 'failed') { error = result.message; publish(); return true; }
      error = null;
      keep(result.token, await emailFor(result.token.token));
      publish();
      return true;
    },

    /** Signs out of this computer. Chats already downloaded stay; nothing is deleted anywhere. */
    async signOut(): Promise<AccountState> {
      const token = liveToken();
      const saved = read();
      if (token && deps.apiUrl) {
        // Best effort: the server forgets the token, but signing out must work offline too.
        try { await http(`${deps.apiUrl}/api/desktop-auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${token}` } }); } catch { /* offline */ }
      }
      if (saved) deps.vault.remove(saved.credentialId);
      write(null);
      error = null;
      return publish();
    },

    /** For the sync client only (main process). Never sent to a window. */
    token: liveToken,
  };
}

export type AccountHost = ReturnType<typeof createAccountHost>;
