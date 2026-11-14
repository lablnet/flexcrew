import { describe, expect, it } from 'vitest';
import { DesktopAuthService } from '../../src/apps/desktop-auth/service/desktopAuthService.js';
import { desktopMayReach, isDesktopToken, newDesktopToken, sha256Base64Url, verifierMatches } from '../../src/apps/desktop-auth/service/desktopAuthPolicy.js';

describe('desktop auth policy', () => {
  it('accepts only the verifier that hashes to the challenge', () => {
    const verifier = 'v'.repeat(43);
    expect(verifierMatches(sha256Base64Url(verifier), verifier)).toBe(true);
    expect(verifierMatches(sha256Base64Url(verifier), 'w'.repeat(43))).toBe(false);
  });
  it('mints recognisable, unguessable tokens', () => {
    const a = newDesktopToken();
    expect(isDesktopToken(a)).toBe(true);
    expect(a).not.toBe(newDesktopToken());
    expect(a.length).toBeGreaterThan(40);
    expect(isDesktopToken('eyJhbGciOi')).toBe(false);
  });
  it('lets a desktop token reach sync, /auth/me and its own logout, nothing else', () => {
    for (const ok of ['/sync/chats', '/sync/chats/x/messages', '/auth/me', '/desktop-auth/logout']) expect(desktopMayReach(ok)).toBe(true);
    for (const no of ['/provider-keys/openai', '/workspaces', '/auth/me/export', '/auth/me/delete', '/desktop-auth/authorize', '/desktop-auth/sessions', '/desktop-auth/sessions/abc', '/desktop-auth/logout/x', '/syncx', '/runs']) expect(desktopMayReach(no)).toBe(false);
  });
});

describe('DesktopAuthService.verify', () => {
  const make = (lastUsed: Date, found = true) => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const db = { query: async (sql: string, params: unknown[] = []) => { queries.push({ sql, params }); return sql.startsWith('select') && found ? [{ id: 's1', user_id: 'u', email: 'e', last_used_at: lastUsed }] : []; } };
    return { service: new DesktopAuthService(db as never), queries };
  };
  it('does not touch a session used within the hour, and never slides expiry', async () => {
    const { service, queries } = make(new Date());
    expect((await service.verify('fcd_x')).id).toBe('u');
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toMatch(/created_at > now\(\) - make_interval/);
  });
  it('touches last_used_at when it is older than an hour, without changing expires_at', async () => {
    const { service, queries } = make(new Date(Date.now() - 2 * 3600_000));
    await service.verify('fcd_x');
    expect(queries).toHaveLength(2);
    expect(queries[1]!.sql).toMatch(/set last_used_at = now\(\) where/);
    expect(queries[1]!.sql).not.toMatch(/expires_at/);
  });
  it('refuses an expired or too old session', async () => {
    await expect(make(new Date(), false).service.verify('fcd_x')).rejects.toMatchObject({ statusCode: 401 });
  });
});
