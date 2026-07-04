import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AuthUser, TokenVerifier } from '../../core/ports/auth.js';
import { ApiError } from '../../core/errors/ApiError.js';

export interface JwtVerifierOptions {
  supabaseUrl: string;
  issuer?: string;
  jwksUrl?: string;
}

/**
 * Verifies Supabase Auth access tokens locally against the project's JWKS (keys are cached and
 * refreshed by `jose`), so authenticating a request costs no network round trip.
 */
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly keys;
  private readonly issuer: string;

  constructor(options: JwtVerifierOptions) {
    const base = options.supabaseUrl.replace(/\/$/, '');
    this.issuer = options.issuer ?? `${base}/auth/v1`;
    this.keys = createRemoteJWKSet(new URL(options.jwksUrl ?? `${base}/auth/v1/.well-known/jwks.json`));
  }

  async verify(token: string): Promise<AuthUser> {
    try {
      const { payload } = await jwtVerify(token, this.keys, { issuer: this.issuer, audience: 'authenticated' });
      if (typeof payload.sub !== 'string') throw new Error('missing subject');
      return { id: payload.sub, email: typeof payload.email === 'string' ? payload.email : null };
    } catch {
      // Never reveal why (expired vs forged vs wrong issuer) to the caller.
      throw ApiError.unauthorized('Invalid or expired token');
    }
  }
}
