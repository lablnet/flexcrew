import type { Database } from '../../../core/ports/database.js';
import type { AuthUser } from '../../../core/ports/auth.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { updateDisplayName, upsertProfile, type Profile } from '../model/profileModel.js';

export class AuthService {
  constructor(private readonly db: Database) {}

  /** The signed-in user's profile (created on first request). */
  me(user: AuthUser): Promise<Profile> {
    return upsertProfile(this.db, user);
  }

  async rename(user: AuthUser, displayName: string | null): Promise<Profile> {
    await upsertProfile(this.db, user);
    const profile = await updateDisplayName(this.db, user.id, displayName);
    if (!profile) throw ApiError.notFound('Profile not found');
    return profile;
  }
}
