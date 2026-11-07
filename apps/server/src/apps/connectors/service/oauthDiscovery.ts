export interface DiscoveredOAuth { authUrl: string; tokenUrl: string; registrationUrl?: string; scope?: string }

const isUrl = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try { const u = new URL(value); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
};

/**
 * Reads the provider's OAuth metadata (RFC 8414) from the connector's own origin. Returns null when the
 * server publishes none. `fetchImpl` must be the guarded fetch: the address comes from the user.
 */
export async function discoverOAuth(fetchImpl: typeof fetch, connectorUrl: string): Promise<DiscoveredOAuth | null> {
  const origin = new URL(connectorUrl).origin;
  const response = await fetchImpl(`${origin}/.well-known/oauth-authorization-server`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!response?.ok) return null;
  const meta = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!meta || !isUrl(meta.authorization_endpoint) || !isUrl(meta.token_endpoint)) return null;
  const methods = Array.isArray(meta.code_challenge_methods_supported) ? meta.code_challenge_methods_supported : ['S256'];
  if (!methods.includes('S256')) return null;
  const scopes = Array.isArray(meta.scopes_supported) ? meta.scopes_supported.filter((s): s is string => typeof s === 'string') : [];
  return {
    authUrl: meta.authorization_endpoint,
    tokenUrl: meta.token_endpoint,
    ...(isUrl(meta.registration_endpoint) ? { registrationUrl: meta.registration_endpoint } : {}),
    ...(scopes.length ? { scope: scopes.join(' ').slice(0, 500) } : {}),
  };
}

/** Dynamic client registration (RFC 7591) as a public client that uses PKCE. */
export async function registerClient(fetchImpl: typeof fetch, registrationUrl: string, redirectUri: string): Promise<{ clientId: string; clientSecret?: string }> {
  const response = await fetchImpl(registrationUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_name: 'FlexCrew', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], token_endpoint_auth_method: 'none',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json().catch(() => null)) as { client_id?: string; client_secret?: string; error_description?: string; error?: string } | null;
  if (!response.ok || !payload?.client_id) throw new Error(payload?.error_description ?? payload?.error ?? `Registration failed (${response.status})`);
  return { clientId: payload.client_id, ...(payload.client_secret ? { clientSecret: payload.client_secret } : {}) };
}
