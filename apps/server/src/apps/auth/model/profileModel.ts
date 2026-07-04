import type { Queryable } from '../../../core/ports/database.js';
import type { AuthUser } from '../../../core/ports/auth.js';

export interface Profile {
  id: string;
  email: string | null;
  displayName: string | null;
  createdAt: string;
}

interface ProfileRow { id: string; email: string | null; display_name: string | null; created_at: Date }

const toProfile = (row: ProfileRow): Profile => ({
  id: row.id, email: row.email, displayName: row.display_name, createdAt: row.created_at.toISOString(),
});

/** Creates the profile on first sight of a user and keeps the email in sync afterwards. */
export async function upsertProfile(db: Queryable, user: AuthUser): Promise<Profile> {
  const rows = await db.query<ProfileRow>(
    `insert into public.profiles (id, email) values ($1, $2)
     on conflict (id) do update set email = coalesce(excluded.email, public.profiles.email)
     returning id, email, display_name, created_at`,
    [user.id, user.email],
  );
  return toProfile(rows[0]!);
}

export async function updateDisplayName(db: Queryable, userId: string, displayName: string | null): Promise<Profile | null> {
  const rows = await db.query<ProfileRow>(
    'update public.profiles set display_name = $2 where id = $1 returning id, email, display_name, created_at',
    [userId, displayName],
  );
  return rows[0] ? toProfile(rows[0]) : null;
}
