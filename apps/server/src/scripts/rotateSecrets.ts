import { loadEnv } from '../core/config/env.js';
import { AesSecretBox } from '../lib/crypto/aesSecretBox.js';
import { KeyRingSecretBox } from '../lib/crypto/keyRingSecretBox.js';
import { PostgresDatabase } from '../lib/db/postgres.js';
import type { Database } from '../core/ports/database.js';

/** Where encrypted values live. `oauth` is encrypted JSON, the others are single secrets. */
export const ENCRYPTED_COLUMNS: ReadonlyArray<{ table: string; column: string }> = [
  { table: 'provider_keys', column: 'secret' },
  { table: 'connectors', column: 'secret' },
  { table: 'connectors', column: 'oauth' },
];

/** Re-encrypts every stored secret that still needs an older key. Returns how many values were rewritten. */
export async function rotateSecrets(db: Database, ring: KeyRingSecretBox): Promise<number> {
  let rewritten = 0;
  for (const { table, column } of ENCRYPTED_COLUMNS) {
    const rows = await db.query<{ id: string; value: string }>(`select id, ${column} as value from public.${table} where ${column} is not null`);
    for (const row of rows) {
      if (!ring.needsRotation(row.value)) continue;
      // decrypt() throws if no key opens it; that aborts the run before anything is half-written for this value.
      await db.query(`update public.${table} set ${column} = $2 where id = $1 and ${column} = $3`, [row.id, ring.encrypt(ring.decrypt(row.value)), row.value]);
      rewritten += 1;
    }
  }
  return rewritten;
}

async function main(): Promise<void> {
  const env = loadEnv();
  const ring = new KeyRingSecretBox(
    new AesSecretBox(env.SECRETS_MASTER_KEY),
    env.SECRETS_PREVIOUS_KEYS.split(',').map((k) => k.trim()).filter(Boolean).map((k) => new AesSecretBox(k)),
  );
  const db = new PostgresDatabase(env.DATABASE_URL, env.DATABASE_POOL_MAX);
  try { console.log(`Re-encrypted ${await rotateSecrets(db, ring)} secret(s).`); } finally { await db.close(); }
}

if (process.argv[1]?.endsWith('rotateSecrets.ts') || process.argv[1]?.endsWith('rotateSecrets.js')) void main();
