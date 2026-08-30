/**
 * Passwords the user chose to save for an SSH machine. The secret lives in the OS-encrypted
 * credential store (never in `remote-connections.json`); this file keeps only which credential
 * belongs to which machine. A password is saved only from the user's own click in the app, is
 * handed to ssh through `SSH_ASKPASS` (core `askpass.ts`) and is never returned to the renderer.
 */
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

/** The part of the credential store this needs (satisfied by `CredentialStore`). */
export interface PasswordVault {
  available(): boolean;
  put(secret: string, sessionOnly: boolean): string;
  get(id?: string): string | undefined;
  remove(id?: string): void;
}

export const PASSWORD_LIMITS = { chars: 1024, machines: 50 } as const;

export class RemotePasswordError extends Error {}

/** A password ssh can read back as one line: no line breaks or null characters, not empty, not huge. */
export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new RemotePasswordError('Enter the password.');
  if (value.length > PASSWORD_LIMITS.chars) throw new RemotePasswordError(`Keep the password under ${PASSWORD_LIMITS.chars} characters.`);
  if (/[\r\n\0]/.test(value)) throw new RemotePasswordError('A password with a line break or a null character cannot be passed to ssh.');
  return value;
}

export function createRemotePasswords(deps: { file: string; vault: PasswordVault }) {
  function readIndex(): Record<string, string> {
    try {
      const parsed: unknown = JSON.parse(readFileSync(deps.file, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
      return {};
    }
  }
  function writeIndex(index: Record<string, string>): void {
    mkdirSync(dirname(deps.file), { recursive: true });
    const temp = `${deps.file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(index, null, 2), { mode: 0o600 });
    renameSync(temp, deps.file);
  }

  return {
    /** Whether passwords can be stored at all here (the system keyring is available). */
    available: () => deps.vault.available(),

    /** Machines that have a saved password. */
    ids: (): string[] => Object.keys(readIndex()).filter(id => {
      try { return !!deps.vault.get(readIndex()[id]); } catch { return false; }
    }),

    /**
     * The password of a machine, or null. For the ssh helper only; never sent to the renderer. When the machine's
     * address is given it must be the one the password was saved for.
     */
    get(connectionId: string, addressKey?: string): string | null {
      try {
        const stored = deps.vault.get(readIndex()[connectionId]);
        if (stored === undefined) return null;
        const split = stored.indexOf('\n');
        // A password has no line break (see `validatePassword`), so a stored line break marks "address, then password".
        if (split === -1) return stored;
        return addressKey === undefined || stored.slice(0, split) === addressKey ? stored.slice(split + 1) : null;
      } catch {
        return null;
      }
    },

    /** Save (or replace) the password of a machine. */
    set(connectionId: string, password: unknown, addressKey?: string): void {
      const secret = validatePassword(password);
      if (!deps.vault.available()) throw new RemotePasswordError('Secure storage is unavailable. Unlock your system keyring to save a password.');
      const index = readIndex();
      if (!(connectionId in index) && Object.keys(index).length >= PASSWORD_LIMITS.machines) throw new RemotePasswordError('Too many saved passwords.');
      const previous = index[connectionId];
      index[connectionId] = deps.vault.put(addressKey === undefined ? secret : `${addressKey}\n${secret}`, false);
      writeIndex(index);
      if (previous) { try { deps.vault.remove(previous); } catch { /* the old secret is unreachable now either way */ } }
    },

    /** Forget the password of a machine (it was removed, its address changed, or the user asked). */
    forget(connectionId: string): void {
      const index = readIndex();
      const credential = index[connectionId];
      if (credential === undefined) return;
      delete index[connectionId];
      writeIndex(index);
      try { deps.vault.remove(credential); } catch { /* nothing left to protect */ }
    },
  };
}

export type RemotePasswords = ReturnType<typeof createRemotePasswords>;
