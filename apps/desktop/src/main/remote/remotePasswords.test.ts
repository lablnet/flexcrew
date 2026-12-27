import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PASSWORD_LIMITS, createRemotePasswords, validatePassword, type PasswordVault } from './remotePasswords.js';

/** An in-memory vault; the "encryption" is that the file never sees the secret. */
function vault(available = true): PasswordVault & { stored: Map<string, string> } {
  const stored = new Map<string, string>();
  let next = 0;
  return {
    stored,
    available: () => available,
    put: secret => { const id = `cred-${next++}`; stored.set(id, secret); return id; },
    get: id => (id ? stored.get(id) : undefined),
    remove: id => { if (id) stored.delete(id); },
  };
}
const passwords = (v = vault()) => {
  const file = join(mkdtempSync(join(tmpdir(), 'remote-passwords-')), 'sub', 'passwords.json');
  return { file, v, store: createRemotePasswords({ file, vault: v }) };
};

describe('remote passwords', () => {
  it('saves a password in the vault and only the credential id on disk', () => {
    const { file, v, store } = passwords();
    store.set('conn-00000001', 'hunter2 with spaces');
    expect(store.get('conn-00000001')).toBe('hunter2 with spaces');
    expect(store.ids()).toEqual(['conn-00000001']);
    expect(readFileSync(file, 'utf8')).not.toContain('hunter2');
    // Unix file modes only; on Windows the file is private by living in the user's own profile.
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
    expect(v.stored.size).toBe(1);
  });

  it('replaces a password without leaving the old secret behind, and forgets on request', () => {
    const { v, store } = passwords();
    store.set('conn-00000001', 'first');
    store.set('conn-00000001', 'second');
    expect(store.get('conn-00000001')).toBe('second');
    expect([...v.stored.values()]).toEqual(['second']);
    store.forget('conn-00000001');
    expect(store.get('conn-00000001')).toBeNull();
    expect(store.ids()).toEqual([]);
    expect(v.stored.size).toBe(0);
    expect(() => store.forget('conn-never')).not.toThrow();
  });

  it('refuses to save without a keyring, and never returns a secret for an unknown machine', () => {
    const none = passwords(vault(false));
    expect(none.store.available()).toBe(false);
    expect(() => none.store.set('conn-00000001', 'x')).toThrow(/keyring/);
    expect(none.store.get('conn-00000001')).toBeNull();
  });

  it('validates what ssh could not read back as one line', () => {
    expect(() => validatePassword('')).toThrow(/Enter/);
    expect(() => validatePassword(5)).toThrow(/Enter/);
    expect(() => validatePassword('a\nb')).toThrow(/line break/);
    expect(() => validatePassword('a\0b')).toThrow(/null/);
    expect(() => validatePassword('x'.repeat(PASSWORD_LIMITS.chars + 1))).toThrow(/under/);
    expect(validatePassword('p@ss "quoted" \\ $HOME')).toBe('p@ss "quoted" \\ $HOME');
  });

  it('keeps a bounded number of machines', () => {
    const { store } = passwords();
    for (let i = 0; i < PASSWORD_LIMITS.machines; i++) store.set(`conn-${String(i).padStart(8, '0')}`, 'x');
    expect(() => store.set('conn-ffffffff', 'x')).toThrow(/Too many/);
    store.set('conn-00000000', 'replaced');
    expect(store.get('conn-00000000')).toBe('replaced');
  });

  it('hands a password only to the address it was saved for', () => {
    const { store: p } = passwords();
    p.set('m1', 'pw-for-new-host', '["ssh","new.example.com",null,null,null]');
    expect(p.get('m1', '["ssh","new.example.com",null,null,null]')).toBe('pw-for-new-host');
    // An older chat still holds the machine as it was (same id, old host): it gets nothing.
    expect(p.get('m1', '["ssh","old.example.com",null,null,null]')).toBeNull();
    // No address asked for (nothing that sends a password): the plain lookup still answers.
    expect(p.get('m1')).toBe('pw-for-new-host');
  });
});

