import { createCipheriv } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptMacChromiumCookieValue,
  keychainHelperEnv,
  stripChromiumDomainHash,
} from '../src/main/browser/browserImport/chromiumCookies.js';

/** Encrypt like macOS Chromium: `v10` + AES-128-CBC with a 16-space IV. */
function encryptV10(plaintext: Buffer, key: Buffer): Buffer {
  const cipher = createCipheriv('aes-128-cbc', key, Buffer.alloc(16, 0x20));
  return Buffer.concat([Buffer.from('v10'), cipher.update(plaintext), cipher.final()]);
}

describe('stripChromiumDomainHash', () => {
  it('strips the 32-byte hash, including when the cookie value is empty', () => {
    expect(stripChromiumDomainHash(Buffer.alloc(32, 1), true).length).toBe(0);
    expect(stripChromiumDomainHash(Buffer.concat([Buffer.alloc(32, 1), Buffer.from('v')]), true).toString()).toBe('v');
  });

  it('leaves shorter or pre-v24 plaintexts unchanged', () => {
    expect(stripChromiumDomainHash(Buffer.alloc(31, 1), true).length).toBe(31);
    expect(stripChromiumDomainHash(Buffer.alloc(40, 1), false).length).toBe(40);
  });
});

describe('decryptMacChromiumCookieValue', () => {
  const key = Buffer.alloc(16, 7);

  it('returns an empty value for a v24+ cookie whose plaintext is only the hash', () => {
    const encrypted = encryptV10(Buffer.alloc(32, 9), key);
    expect(decryptMacChromiumCookieValue(encrypted, key, true)).toBe('');
  });

  it('decrypts values with and without the domain hash', () => {
    const hashed = encryptV10(Buffer.concat([Buffer.alloc(32, 9), Buffer.from('session=1')]), key);
    expect(decryptMacChromiumCookieValue(hashed, key, true)).toBe('session=1');
    expect(decryptMacChromiumCookieValue(encryptV10(Buffer.from('plain'), key), key, false)).toBe('plain');
  });

  it('rejects unknown prefixes and wrong keys', () => {
    expect(decryptMacChromiumCookieValue(Buffer.from('v20xxxxxxxxxxxxxxxx'), key, false)).toBeNull();
    expect(decryptMacChromiumCookieValue(encryptV10(Buffer.from('x'), key), Buffer.alloc(16, 1), false)).toBeNull();
  });
});

describe('keychainHelperEnv', () => {
  it('passes only a fixed PATH and the identity variables', () => {
    const env = keychainHelperEnv({
      PATH: '/evil/bin:/usr/bin',
      HOME: '/Users/me',
      USER: 'me',
      LOGNAME: 'me',
      DYLD_INSERT_LIBRARIES: '/tmp/x.dylib',
      NODE_OPTIONS: '--require /tmp/x.js',
    });
    expect(env).toEqual({ PATH: '/usr/bin:/bin', HOME: '/Users/me', USER: 'me', LOGNAME: 'me' });
  });
});
