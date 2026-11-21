import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CredentialStore, type CredentialEncryption } from './credentialStore.js';

/** A stand-in for Electron's safeStorage: "encrypts" with a key, and fails for any other key. */
function encryption(key: string): CredentialEncryption {
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'test',
    encryptString: (value) => Buffer.from(`${key}:${value}`),
    decryptString: (value) => {
      const text = value.toString();
      if (!text.startsWith(`${key}:`)) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
      return text.slice(key.length + 1);
    },
  };
}

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'flexcrew-credentials-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

describe('CredentialStore with a file another install wrote', () => {
  it('reports it as locked, and saving fails until it starts fresh', () => {
    const dir = tempDir();
    new CredentialStore(dir, encryption('old-install'), 'win32').put('sk-old', false);
    const store = new CredentialStore(dir, encryption('this-install'), 'win32');

    expect(store.locked()).toBe(true);
    expect(() => store.put('sk-new', false)).toThrow(/could not be unlocked/);

    const backup = store.startFresh(new Date('2026-12-16T10:20:30.000Z'));
    expect(backup).toBe('credentials.enc.bak-2026-12-16T10-20-30-000Z');
    expect(readdirSync(dir).sort()).toEqual([backup]);
    expect(store.locked()).toBe(false);

    const id = store.put('sk-new', false);
    expect(store.get(id)).toBe('sk-new');
  });

  it('never moves a file it can read', () => {
    const dir = tempDir();
    const store = new CredentialStore(dir, encryption('same'), 'win32');
    const id = store.put('sk-kept', false);
    expect(store.locked()).toBe(false);
    expect(store.startFresh()).toBeUndefined();
    expect(store.get(id)).toBe('sk-kept');
  });

  it('is not locked before anything was saved, and is locked when the file cannot be read back', () => {
    const dir = tempDir();
    const store = new CredentialStore(dir, encryption('same'), 'win32');
    expect(store.locked()).toBe(false);
    writeFileSync(join(dir, 'credentials.enc'), 'same:not json');
    expect(store.locked()).toBe(true);
  });
});
