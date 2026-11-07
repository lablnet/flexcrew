import { describe, expect, it } from 'vitest';
import { oauthRedirectUri, readOAuthCallback } from './oauthRedirect.js';

describe('oauth redirect', () => {
  it('builds the redirect address on the current origin', () => {
    expect(oauthRedirectUri('https://app.example')).toBe('https://app.example/oauth/callback');
  });
  it('reads a code or an error from the callback address', () => {
    expect(readOAuthCallback('?code=abc&state=xyz')).toEqual({ code: 'abc', state: 'xyz', error: null });
    expect(readOAuthCallback('?error=access_denied&error_description=No%20thanks').error).toBe('No thanks');
  });
});
