export interface AuthUser {
  id: string;
  email: string | null;
}

/** Verifies an access token issued by the identity provider (Supabase Auth). */
export interface TokenVerifier {
  /** Resolves the user, or rejects when the token is missing, malformed, expired or not ours. */
  verify(token: string): Promise<AuthUser>;
}
