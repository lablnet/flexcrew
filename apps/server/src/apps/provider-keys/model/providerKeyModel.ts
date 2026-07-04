import type { Queryable } from '../../../core/ports/database.js';
import type { ProviderId } from '../../../core/ports/modelFactory.js';

export interface ProviderKeyRow {
  provider: ProviderId;
  secret: string | null;
  last4: string | null;
  baseUrl: string | null;
  updatedAt: string;
}

interface Row { provider: ProviderId; secret: string | null; last4: string | null; base_url: string | null; updated_at: Date }

const toRow = (row: Row): ProviderKeyRow => ({
  provider: row.provider, secret: row.secret, last4: row.last4, baseUrl: row.base_url, updatedAt: row.updated_at.toISOString(),
});

export async function listProviderKeys(db: Queryable, userId: string): Promise<ProviderKeyRow[]> {
  const rows = await db.query<Row>(
    'select provider, secret, last4, base_url, updated_at from public.provider_keys where user_id = $1 order by provider', [userId],
  );
  return rows.map(toRow);
}

export async function getProviderKey(db: Queryable, userId: string, provider: ProviderId): Promise<ProviderKeyRow | null> {
  const rows = await db.query<Row>(
    'select provider, secret, last4, base_url, updated_at from public.provider_keys where user_id = $1 and provider = $2', [userId, provider],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function upsertProviderKey(
  db: Queryable, userId: string, provider: ProviderId, values: { secret: string | null; last4: string | null; baseUrl: string | null },
): Promise<void> {
  await db.query(
    `insert into public.provider_keys (user_id, provider, secret, last4, base_url) values ($1, $2, $3, $4, $5)
     on conflict (user_id, provider) do update
       set secret = excluded.secret, last4 = excluded.last4, base_url = excluded.base_url, updated_at = now()`,
    [userId, provider, values.secret, values.last4, values.baseUrl],
  );
}

export async function deleteProviderKey(db: Queryable, userId: string, provider: ProviderId): Promise<boolean> {
  const rows = await db.query('delete from public.provider_keys where user_id = $1 and provider = $2 returning id', [userId, provider]);
  return rows.length > 0;
}
