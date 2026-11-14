import type { Database } from '../../../core/ports/database.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import type { AuthUser, TokenVerifier } from '../../../core/ports/auth.js';
import { CODE_TTL_MS, SESSION_TTL_MS, TOUCH_INTERVAL_MS, isDesktopToken, newDesktopToken, newSecret, sha256Hex, verifierMatches } from './desktopAuthPolicy.js';

export class DesktopAuthService {
  constructor(private readonly db: Database) {}

  /** Called from the signed-in web page after the user pressed Continue. The code is single-use and short-lived. */
  async authorize(userId: string, challenge: string): Promise<{ code: string }> {
    const code = newSecret(32);
    await this.db.query(`delete from public.desktop_auth_codes where expires_at < now()`);
    await this.db.query(`insert into public.desktop_auth_codes (code_hash, user_id, challenge, expires_at) values ($1, $2, $3, $4)`,
      [sha256Hex(code), userId, challenge, new Date(Date.now() + CODE_TTL_MS)]);
    return { code };
  }

  /** The app trades code + its secret verifier for a token. Any failure looks the same, and the code is burned first. */
  async exchange(code: string, verifier: string, deviceName: string): Promise<{ token: string; expiresAt: string }> {
    const [row] = await this.db.query<{ user_id: string; challenge: string; expires_at: Date | string }>(
      `delete from public.desktop_auth_codes where code_hash = $1 returning user_id, challenge, expires_at`, [sha256Hex(code)]);
    if (!row || new Date(row.expires_at) < new Date() || !verifierMatches(row.challenge, verifier)) throw ApiError.unauthorized('This sign-in link expired. Start again from the app.');
    const token = newDesktopToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db.query(`insert into public.desktop_sessions (user_id, token_hash, device_name, expires_at) values ($1, $2, $3, $4)`, [row.user_id, sha256Hex(token), deviceName, expiresAt]);
    return { token, expiresAt: expiresAt.toISOString() };
  }

  async list(userId: string) {
    const rows = await this.db.query<{ id: string; device_name: string; created_at: Date | string; last_used_at: Date | string }>(
      `select id, device_name, created_at, last_used_at from public.desktop_sessions where user_id = $1 and expires_at > now() order by created_at desc limit 50`, [userId]);
    return rows.map((r) => ({ id: r.id, deviceName: r.device_name, createdAt: new Date(r.created_at).toISOString(), lastUsedAt: new Date(r.last_used_at).toISOString() }));
  }

  async revoke(userId: string, sessionId: string): Promise<void> {
    const rows = await this.db.query(`delete from public.desktop_sessions where id = $1 and user_id = $2 returning id`, [sessionId, userId]);
    if (!rows.length) throw ApiError.notFound('Session not found');
  }

  /** Signing out on the device itself: revokes exactly the token it presented. */
  async revokeToken(token: string): Promise<void> {
    await this.db.query(`delete from public.desktop_sessions where token_hash = $1`, [sha256Hex(token)]);
  }

  /**
   * The token's lifetime is absolute (`expires_at`, set once at exchange, and never more than SESSION_TTL from
   * `created_at` even for rows an older build slid forward). Use only records `last_used_at`, at most once an hour.
   */
  async verify(token: string): Promise<AuthUser> {
    const hash = sha256Hex(token);
    const [row] = await this.db.query<{ id: string; user_id: string; email: string | null; last_used_at: Date | string }>(
      `select s.id, s.user_id, u.email, s.last_used_at from public.desktop_sessions s join auth.users u on u.id = s.user_id
        where s.token_hash = $1 and s.expires_at > now() and s.created_at > now() - make_interval(secs => $2)`, [hash, SESSION_TTL_MS / 1000]);
    if (!row) throw ApiError.unauthorized();
    if (Date.now() - new Date(row.last_used_at).getTime() > TOUCH_INTERVAL_MS) {
      await this.db.query(`update public.desktop_sessions set last_used_at = now() where id = $1`, [row.id]).catch(() => undefined);
    }
    return { id: row.user_id, email: row.email, via: 'desktop' };
  }
}

/** Accepts desktop tokens (`fcd_…`) and falls back to the identity provider for everything else. */
export class CompositeTokenVerifier implements TokenVerifier {
  constructor(private readonly primary: TokenVerifier, private readonly desktop: DesktopAuthService) {}
  verify(token: string): Promise<AuthUser> {
    return isDesktopToken(token) ? this.desktop.verify(token) : this.primary.verify(token);
  }
}
