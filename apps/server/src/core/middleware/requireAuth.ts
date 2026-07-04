import type { RequestHandler } from 'express';
import { ApiError } from '../errors/ApiError.js';
import type { AuthUser, TokenVerifier } from '../ports/auth.js';

/** Extracts a bearer token from the Authorization header, or null. */
export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return match?.[1] ?? null;
}

/**
 * Requires a valid Supabase access token and attaches the user as `req.user`.
 * Applied to the whole `/api` tree; only public probes (`/health`) sit outside it.
 */
export function requireAuth(verifier: TokenVerifier): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = bearerToken(req.get('authorization'));
      if (!token) throw ApiError.unauthorized();
      req.user = await verifier.verify(token);
      req.log = req.log.child({ userId: req.user.id });
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** The authenticated user. Controllers behind `requireAuth` use this instead of touching `req.user` directly. */
export function currentUser(req: { user?: AuthUser }): AuthUser {
  if (!req.user) throw ApiError.unauthorized();
  return req.user;
}
