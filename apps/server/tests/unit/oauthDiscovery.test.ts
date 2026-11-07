import { describe, expect, it } from 'vitest';
import { discoverOAuth, registerClient } from '../../src/apps/connectors/service/oauthDiscovery.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('discoverOAuth', () => {
  it('reads endpoints from the connector origin', async () => {
    let asked = '';
    const fetchImpl = (async (url: string) => { asked = url; return json({ authorization_endpoint: 'https://a.example/auth', token_endpoint: 'https://a.example/token', registration_endpoint: 'https://a.example/register', scopes_supported: ['read', 'write'] }); }) as never;
    expect(await discoverOAuth(fetchImpl, 'https://mcp.example.com/v1/rpc')).toEqual({ authUrl: 'https://a.example/auth', tokenUrl: 'https://a.example/token', registrationUrl: 'https://a.example/register', scope: 'read write' });
    expect(asked).toBe('https://mcp.example.com/.well-known/oauth-authorization-server');
  });
  it('returns null when nothing is published, endpoints are bad, or PKCE S256 is unsupported', async () => {
    expect(await discoverOAuth((async () => json({}, 404)) as never, 'https://x.example/m')).toBeNull();
    expect(await discoverOAuth((async () => json({ authorization_endpoint: 'javascript:alert(1)', token_endpoint: 'https://a/t' })) as never, 'https://x.example/m')).toBeNull();
    expect(await discoverOAuth((async () => json({ authorization_endpoint: 'https://a/a', token_endpoint: 'https://a/t', code_challenge_methods_supported: ['plain'] })) as never, 'https://x.example/m')).toBeNull();
    expect(await discoverOAuth((async () => { throw new Error('boom'); }) as never, 'https://x.example/m')).toBeNull();
  });
});

describe('registerClient', () => {
  it('registers a public PKCE client', async () => {
    let sent: { redirect_uris: string[]; token_endpoint_auth_method: string } | undefined;
    const fetchImpl = (async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return json({ client_id: 'abc' }, 201); }) as never;
    expect(await registerClient(fetchImpl, 'https://a/reg', 'https://app/oauth/callback')).toEqual({ clientId: 'abc' });
    expect(sent).toMatchObject({ redirect_uris: ['https://app/oauth/callback'], token_endpoint_auth_method: 'none' });
  });
  it('throws the provider message on failure', async () => {
    await expect(registerClient((async () => json({ error_description: 'nope' }, 400)) as never, 'https://a/reg', 'https://app/cb')).rejects.toThrow('nope');
  });
});
