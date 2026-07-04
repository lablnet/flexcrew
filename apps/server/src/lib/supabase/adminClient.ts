import { ApiError } from '../../core/errors/ApiError.js';
import type { IdentityAdmin } from '../../core/ports/identityAdmin.js';

/** Supabase Auth admin API (needs the project's secret key, which must never reach the browser). */
export class SupabaseIdentityAdmin implements IdentityAdmin {
  readonly enabled = true;

  constructor(private readonly supabaseUrl: string, private readonly secretKey: string) {}

  async deleteUser(userId: string): Promise<void> {
    const response = await fetch(`${this.supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { apikey: this.secretKey, authorization: `Bearer ${this.secretKey}` },
    });
    if (!response.ok && response.status !== 404) throw new ApiError('Could not delete the account right now', 502, 'identity_unavailable');
  }
}

export class DisabledIdentityAdmin implements IdentityAdmin {
  readonly enabled = false;

  async deleteUser(): Promise<void> {
    throw new ApiError('Account deletion is not configured on this server', 501, 'not_configured');
  }
}
