import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Database } from '../../src/core/ports/database.js';
import type { SecretBox } from '../../src/core/ports/secretBox.js';
import { buildAuthorizationUrl, createPkcePair, currentAccessToken, exchangeCode, needsRefresh, oauthStatus, readOAuth, readVerifier, redirectProblem, writeOAuth, type OAuthState } from '../../src/apps/connectors/service/oauth.js';

const box: SecretBox = { encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.replace(/^enc:/, '') } as SecretBox;
const cfg: OAuthState = { authUrl: 'https://idp.example/auth', tokenUrl: 'https://idp.example/token', clientId: 'cid', scope: 'read' };
const tokenFetch = (payload: object, status = 200, seen: { body?: URLSearchParams } = {}): typeof fetch =>
  (async (_url: unknown, init?: RequestInit) => { seen.body = init?.body as URLSearchParams; return new Response(JSON.stringify(payload), { status }); }) as typeof fetch;

describe('PKCE and authorization URL', () => {
  it('derives the S256 challenge from the verifier', () => {
    const { verifier, challenge } = createPkcePair();
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(verifier.length).toBeGreaterThanOrEqual(43);
  });
  it('puts every OAuth parameter in the URL', () => {
    const url = new URL(buildAuthorizationUrl(cfg, 'https://app.example/oauth/callback', 'st', 'ch'));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: 'code', client_id: 'cid', state: 'st', code_challenge: 'ch', code_challenge_method: 'S256', scope: 'read', redirect_uri: 'https://app.example/oauth/callback' });
  });
});

describe('token exchange', () => {
  it('sends the code with its verifier and keeps the tokens', async () => {
    const seen: { body?: URLSearchParams } = {};
    const out = await exchangeCode(tokenFetch({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }, 200, seen), cfg, 'code1', 'ver1', 'https://app/cb', 1000);
    expect(seen.body?.get('grant_type')).toBe('authorization_code');
    expect(seen.body?.get('code_verifier')).toBe('ver1');
    expect(out).toMatchObject({ accessToken: 'a', refreshToken: 'r', expiresAt: 1000 + 3_600_000 });
    expect(oauthStatus(out)).toBe('connected');
  });
  it('reports the provider error', async () => {
    await expect(exchangeCode(tokenFetch({ error: 'invalid_grant', error_description: 'Code expired' }, 400), cfg, 'c', 'v', 'https://app/cb')).rejects.toThrow('Code expired');
  });
});

describe('access token upkeep', () => {
  it('refreshes a token that is about to expire and saves the new one', async () => {
    const stored = writeOAuth(box, { ...cfg, accessToken: 'old', refreshToken: 'r1', expiresAt: 500 });
    expect(needsRefresh(readOAuth(box, stored)!, 1000)).toBe(true);
    const saved: unknown[][] = [];
    const db = { query: async (_sql: string, params: unknown[]) => { saved.push(params); return []; } } as unknown as Database;
    const token = await currentAccessToken(db, box, tokenFetch({ access_token: 'new', expires_in: 60 }), 'c1', 'u1', stored, 1000);
    expect(token).toBe('new');
    expect(readOAuth(box, saved[0]![2] as string)).toMatchObject({ accessToken: 'new', refreshToken: 'r1' });
  });
  it('uses a fresh token as it is and returns null when not connected or refresh fails', async () => {
    const db = { query: async () => [] } as unknown as Database;
    const fresh = writeOAuth(box, { ...cfg, accessToken: 'ok', expiresAt: Date.now() + 3_600_000 });
    expect(await currentAccessToken(db, box, tokenFetch({}), 'c', 'u', fresh)).toBe('ok');
    expect(await currentAccessToken(db, box, tokenFetch({}), 'c', 'u', writeOAuth(box, cfg))).toBeNull();
    const expired = writeOAuth(box, { ...cfg, accessToken: 'x', refreshToken: 'r', expiresAt: 1 });
    expect(await currentAccessToken(db, box, tokenFetch({ error: 'invalid_grant' }, 400), 'c', 'u', expired, 10_000)).toBeNull();
  });
});

describe('redirectProblem', () => {
  const allowed = ['https://app.example', 'http://localhost:5173'];
  it('accepts an allowed origin', () => {
    expect(redirectProblem('https://app.example/oauth/callback', allowed)).toBeNull();
    expect(redirectProblem('http://localhost:5173/cb', allowed)).toBeNull();
  });
  it('rejects other origins, plain http and bad addresses', () => {
    expect(redirectProblem('https://evil.example/cb', allowed)).toMatch(/on this app/);
    expect(redirectProblem('http://app.example/cb', allowed)).toMatch(/https/);
    expect(redirectProblem('http://localhost:9999/cb', allowed)).toMatch(/on this app/);
    expect(redirectProblem('nope', allowed)).toMatch(/not valid/);
    expect(redirectProblem('https://app.example/cb', [])).toMatch(/on this app/);
  });
});

describe('readVerifier', () => {
  const box = { encrypt: (t: string) => `a.b.${t}`, decrypt: (p: string) => p.slice(4) };
  it('decrypts new rows and tolerates legacy plaintext', () => {
    expect(readVerifier(box, box.encrypt('verif'))).toBe('verif');
    expect(readVerifier(box, 'legacyPlainVerifier')).toBe('legacyPlainVerifier');
  });
});
