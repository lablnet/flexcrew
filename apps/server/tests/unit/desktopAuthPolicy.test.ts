import { describe, expect, it } from 'vitest';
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
  it('lets a desktop token reach sync and its own session list, nothing else', () => {
    for (const ok of ['/sync/chats', '/sync/chats/x/messages', '/auth/me', '/desktop-auth/sessions', '/desktop-auth/logout']) expect(desktopMayReach(ok)).toBe(true);
    for (const no of ['/provider-keys/openai', '/workspaces', '/auth/me/export', '/auth/me/delete', '/desktop-auth/authorize', '/syncx', '/runs']) expect(desktopMayReach(no)).toBe(false);
  });
});
