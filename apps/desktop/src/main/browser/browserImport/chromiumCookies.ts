import { execFile } from 'node:child_process';
import { createDecipheriv, pbkdf2 } from 'node:crypto';
import { promisify } from 'node:util';
import type { BrowserCookieRecord } from '@flexcrew/core/types/browserProfiles.js';

const execFileAsync = promisify(execFile);
const pbkdf2Async = promisify(pbkdf2);

/** Absolute path, so a `security` earlier on PATH can never receive the Keychain request. */
const SECURITY_BIN = '/usr/bin/security';

/** Length of the SHA-256 host hash Chromium cookie DB schema v24+ prepends to plaintext. */
export const CHROMIUM_DOMAIN_HASH_BYTES = 32;

/**
 * Minimal environment for the Keychain helper: a fixed PATH plus the identity
 * variables `security` needs, so nothing else from the app's environment
 * (DYLD_*, NODE_OPTIONS, proxies, tokens) leaks into the child process.
 */
export function keychainHelperEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' };
  for (const key of ['HOME', 'USER', 'LOGNAME'] as const) {
    if (source[key]) env[key] = source[key];
  }
  return env;
}

/**
 * Read the browser's cookie password from the macOS Keychain and derive the AES key.
 * Async because macOS may show a Keychain prompt; waiting for it must not freeze the app.
 */
export async function deriveMacChromiumCookieKey(service: string, account: string): Promise<Buffer> {
  const { stdout } = await execFileAsync(
    SECURITY_BIN,
    ['find-generic-password', '-w', '-s', service, '-a', account],
    { encoding: 'utf8', timeout: 60_000, env: keychainHelperEnv() }
  );
  return pbkdf2Async(stdout.trim(), 'saltysalt', 1003, 16, 'sha1');
}

/**
 * Remove the 32-byte domain hash from a v24+ plaintext. A value of exactly 32 bytes
 * is a hash followed by an empty cookie value, so it yields an empty buffer.
 */
export function stripChromiumDomainHash(decrypted: Buffer, stripDomainHash: boolean): Buffer {
  return stripDomainHash && decrypted.length >= CHROMIUM_DOMAIN_HASH_BYTES
    ? decrypted.subarray(CHROMIUM_DOMAIN_HASH_BYTES)
    : decrypted;
}

/** Decrypt a macOS Chromium `v10`/`v11` cookie value; null when it cannot be decrypted. */
export function decryptMacChromiumCookieValue(
  encrypted: Buffer,
  key: Buffer,
  stripDomainHash: boolean
): string | null {
  if (!encrypted || encrypted.length < 4) return null;
  const prefix = encrypted.subarray(0, 3).toString('ascii');
  if (prefix !== 'v10' && prefix !== 'v11') return null;

  try {
    const iv = Buffer.alloc(16, 0x20); // 16 ASCII spaces
    const decipher = createDecipheriv('aes-128-cbc', key, iv);
    const decrypted = Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]);
    return stripChromiumDomainHash(decrypted, stripDomainHash).toString('utf8');
  } catch {
    return null;
  }
}

/** Map Chromium's (and Firefox's) numeric SameSite code onto the cookie record value. */
export function mapChromiumSameSite(code: number | null | undefined): BrowserCookieRecord['sameSite'] {
  if (code === 0) return 'no_restriction';
  if (code === 1) return 'lax';
  if (code === 2) return 'strict';
  return 'unspecified';
}
