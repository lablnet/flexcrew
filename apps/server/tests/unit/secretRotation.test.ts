import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AesSecretBox } from '../../src/lib/crypto/aesSecretBox.js';
import { KeyRingSecretBox } from '../../src/lib/crypto/keyRingSecretBox.js';
import { rotateSecrets } from '../../src/scripts/rotateSecrets.js';

const key = () => randomBytes(32).toString('base64');

describe('key ring', () => {
  it('reads values written under an older key and writes under the new one', () => {
    const oldBox = new AesSecretBox(key());
    const newBox = new AesSecretBox(key());
    const ring = new KeyRingSecretBox(newBox, [oldBox]);
    const legacy = oldBox.encrypt('sk-secret');
    expect(ring.decrypt(legacy)).toBe('sk-secret');
    expect(ring.needsRotation(legacy)).toBe(true);
    const fresh = ring.encrypt('sk-secret');
    expect(ring.needsRotation(fresh)).toBe(false);
    expect(newBox.decrypt(fresh)).toBe('sk-secret');
  });

  it('fails when no key opens the value', () => {
    expect(() => new KeyRingSecretBox(new AesSecretBox(key())).decrypt(new AesSecretBox(key()).encrypt('x'))).toThrow();
  });
});

describe('rotateSecrets', () => {
  it('rewrites only values that still need the old key', async () => {
    const oldBox = new AesSecretBox(key());
    const ring = new KeyRingSecretBox(new AesSecretBox(key()), [oldBox]);
    const store = new Map<string, string>([['a', oldBox.encrypt('one')], ['b', ring.encrypt('two')]]);
    const updates: string[] = [];
    const db = {
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.startsWith('select')) return sql.includes('provider_keys') ? [...store].map(([id, value]) => ({ id, value })) : [];
        updates.push(String(params[0]));
        store.set(String(params[0]), String(params[1]));
        return [];
      },
    } as never;
    expect(await rotateSecrets(db, ring)).toBe(1);
    expect(updates).toEqual(['a']);
    expect(ring.decrypt(store.get('a')!)).toBe('one');
    expect(ring.needsRotation(store.get('a')!)).toBe(false);
  });
});
