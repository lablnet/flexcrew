import { createServer } from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import type { MCPHttpConfig, ConnectorOAuthConfig } from '../../types/mcp.js';
import { ConnectorTokenStore, type ConnectorTokens } from './tokenStore.js';

/** Only explicit HTTPS endpoints may receive OAuth codes or credentials. */
export function validateConnectorOAuth(config: ConnectorOAuthConfig): ConnectorOAuthConfig {
  const fields = new Set(['clientId', 'authorizationUrl', 'tokenUrl', 'revocationUrl', 'scopes']);
  if (!config || typeof config !== 'object' || Object.keys(config).some((key) => !fields.has(key)))
    throw new Error(
      'Use only public native OAuth settings; store API secrets in the credential fields.'
    );
  if (
    typeof config.clientId !== 'string' ||
    !config.clientId.trim() ||
    config.clientId.length > 2048
  )
    throw new Error('OAuth client ID is required.');
  if (typeof config.authorizationUrl !== 'string' || typeof config.tokenUrl !== 'string')
    throw new Error('OAuth authorization and token endpoints are required.');
  for (const endpoint of [config.authorizationUrl, config.tokenUrl, config.revocationUrl].filter(
    Boolean
  )) {
    const url = new URL(endpoint!);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash)
      throw new Error('OAuth endpoints must use HTTPS without embedded credentials or fragments.');
  }
  if (
    config.scopes &&
    (!Array.isArray(config.scopes) ||
      config.scopes.some((s) => typeof s !== 'string' || !s || /\s/.test(s)))
  )
    throw new Error('OAuth scopes must be separate nonempty names.');
  return {
    clientId: config.clientId.trim(),
    authorizationUrl: config.authorizationUrl,
    tokenUrl: config.tokenUrl,
    revocationUrl: config.revocationUrl,
    scopes: config.scopes ? [...config.scopes] : undefined,
  };
}

async function exchange(
  config: ConnectorOAuthConfig,
  params: URLSearchParams
): Promise<ConnectorTokens> {
  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: params,
  });
  // Never expose provider error bodies: they may contain codes or tokens.
  if (!response.ok)
    throw new Error(`OAuth token exchange failed (${response.status}). Sign in again.`);
  const data = (await response.json()) as Record<string, unknown>;
  if (
    typeof data.access_token !== 'string' ||
    !data.access_token ||
    String(data.token_type).toLowerCase() !== 'bearer'
  )
    throw new Error('OAuth provider returned an invalid bearer token.');
  if (data.refresh_token !== undefined && typeof data.refresh_token !== 'string')
    throw new Error('Invalid OAuth refresh token.');
  const lifetime = data.expires_in === undefined ? undefined : Number(data.expires_in);
  if (lifetime !== undefined && (!Number.isFinite(lifetime) || lifetime <= 0))
    throw new Error('Invalid OAuth expiry.');
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token as string | undefined,
    expiresAt: lifetime === undefined ? undefined : Date.now() + lifetime * 1000,
  };
}

/** OAuth authorization-code + PKCE for explicitly configured public native clients. */
export class ConnectorOAuth {
  private readonly store: ConnectorTokenStore;
  private refresh?: Promise<ConnectorTokens>;
  private readonly config: ConnectorOAuthConfig;
  private readonly server: MCPHttpConfig;
  constructor(projectRoot: string, name: string, server: MCPHttpConfig) {
    this.server = server;
    if (!server.oauth) throw new Error('Configure OAuth before signing in.');
    this.config = validateConnectorOAuth(server.oauth);
    if (new URL(server.url).protocol !== 'https:')
      throw new Error('OAuth connector URLs must use HTTPS.');
    this.store = new ConnectorTokenStore(projectRoot, name, server);
  }

  get connected(): boolean {
    return !!this.store.read();
  }

  async accessToken(): Promise<string> {
    const saved = this.store.read();
    if (!saved) throw new Error('Sign in to this connector in Settings.');
    if (!saved.expiresAt || saved.expiresAt > Date.now() + 30000) return saved.accessToken;
    if (!saved.refreshToken)
      throw new Error('Connector sign-in expired. Sign in again in Settings.');
    if (!this.refresh) {
      const revision = this.store.revision();
      const refresh = exchange(
        this.config,
        new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: this.config.clientId,
          refresh_token: saved.refreshToken,
          resource: this.server.url,
        })
      ).then((tokens) => {
        const updated = { ...tokens, refreshToken: tokens.refreshToken ?? saved.refreshToken };
        this.store.saveIfUnchanged(updated, revision);
        return updated;
      });
      this.refresh = refresh;
      void refresh
        .finally(() => {
          if (this.refresh === refresh) this.refresh = undefined;
        })
        .catch(() => {});
    }
    return (await this.refresh).accessToken;
  }

  async signIn(openBrowser: (url: string) => Promise<void>, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    const revision = this.store.revision();
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(32).toString('base64url');
    const listener = createServer();
    await new Promise<void>((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(0, '127.0.0.1', () => {
        listener.removeListener('error', reject);
        resolve();
      });
    });
    const address = listener.address();
    if (!address || typeof address === 'string') {
      listener.close();
      throw new Error('Cannot create OAuth callback.');
    }
    const redirect = `http://127.0.0.1:${address.port}/callback`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort: (() => void) | undefined;
    try {
      const code = new Promise<string>((resolve, reject) => {
        let accepted = false;
        listener.on('request', (request, response) => {
          const callback = new URL(request.url ?? '/', redirect);
          const received = callback.searchParams.get('state') ?? '';
          const valid =
            /^[A-Za-z0-9_-]{43}$/.test(received) &&
            timingSafeEqual(Buffer.from(received), Buffer.from(state));
          if (request.method !== 'GET' || callback.pathname !== '/callback' || !valid || accepted) {
            response.writeHead(400).end('Invalid callback');
            return;
          }
          accepted = true;
          response.setHeader('Content-Type', 'text/plain');
          response.setHeader('Cache-Control', 'no-store');
          response.end('You can return to FlexCrew.');
          const value = callback.searchParams.get('code');
          if (!value || callback.searchParams.has('error'))
            reject(new Error('Connector sign-in was denied.'));
          else resolve(value);
        });
        timer = setTimeout(() => reject(new Error('Connector sign-in timed out.')), 120000);
        abort = () => reject(new Error('Connector sign-in cancelled.'));
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted) abort();
      });
      // Attach rejection immediately so cancellation during openBrowser is handled.
      void code.catch(() => {});
      const authorization = new URL(this.config.authorizationUrl);
      for (const [key, value] of Object.entries({
        response_type: 'code',
        client_id: this.config.clientId,
        redirect_uri: redirect,
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        scope: (this.config.scopes ?? []).join(' '),
        resource: this.server.url,
      }))
        authorization.searchParams.set(key, value);
      await openBrowser(authorization.toString());
      const authorizationCode = await code;
      signal?.throwIfAborted();
      const tokens = await exchange(
        this.config,
        new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: this.config.clientId,
          code: authorizationCode,
          code_verifier: verifier,
          redirect_uri: redirect,
          resource: this.server.url,
        })
      );
      signal?.throwIfAborted();
      this.store.saveIfUnchanged(tokens, revision);
    } finally {
      clearTimeout(timer);
      if (abort) signal?.removeEventListener('abort', abort);
      listener.closeAllConnections();
      listener.close();
    }
  }

  /** Clear locally even when remote revocation is unavailable. Never replay a SaaS action. */
  async signOut(): Promise<void> {
    let saved: ConnectorTokens | undefined;
    try {
      saved = this.store.read();
    } finally {
      this.store.clear();
    }
    if (saved && this.config.revocationUrl) {
      const response = await fetch(this.config.revocationUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: saved.refreshToken ?? saved.accessToken,
          client_id: this.config.clientId,
        }),
      });
      if (!response.ok)
        throw new Error('Disconnected locally; revoke this app in your provider account too.');
    }
  }
}
