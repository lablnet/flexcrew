/** Where the identity provider sends the browser back to. Must be registered with the provider as the redirect URI. */
export const oauthRedirectUri = (origin: string): string => `${origin}/oauth/callback`;

export interface OAuthCallbackParams { code: string | null; state: string | null; error: string | null }

/** Reads the provider's answer from the callback address. */
export function readOAuthCallback(search: string): OAuthCallbackParams {
  const params = new URLSearchParams(search);
  return { code: params.get('code'), state: params.get('state'), error: params.get('error_description') ?? params.get('error') };
}
