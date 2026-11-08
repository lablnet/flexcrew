import { describe, expect, it } from 'vitest';
import { DEEP_LINK_LIMITS, findDeepLinkArgument, parseDeepLink } from './deepLinks.js';

const ok = (url: string) => {
  const result = parseDeepLink(url);
  if (!result.ok) throw new Error(`expected ok, got: ${result.reason}`);
  return result.link;
};
const bad = (url: unknown) => expect(parseDeepLink(url).ok).toBe(false);

describe('parseDeepLink', () => {
  it('parses a new code chat with folder and prompt', () => {
    expect(ok('flexcrew://code/new?folder=%2FUsers%2Fme%2Fapp&q=Fix%20the%20login%20bug')).toEqual({
      kind: 'new-code', folder: '/Users/me/app', prompt: 'Fix the login bug',
    });
  });

  it('accepts a new code chat with nothing, only a prompt, or only a folder', () => {
    expect(ok('flexcrew://code/new')).toEqual({ kind: 'new-code' });
    expect(ok('flexcrew://code/new?q=hello')).toEqual({ kind: 'new-code', prompt: 'hello' });
    expect(ok('flexcrew://code/new?folder=C%3A%5Cwork%5Capp')).toEqual({ kind: 'new-code', folder: 'C:\\work\\app' });
  });

  it('keeps line breaks in a prompt', () => {
    expect(ok('flexcrew://code/new?q=one%0Atwo')).toEqual({ kind: 'new-code', prompt: 'one\ntwo' });
  });

  it('parses an existing chat', () => {
    expect(ok('flexcrew://chat/code-2026-11-25-10-30')).toEqual({ kind: 'open-chat', sessionName: 'code-2026-11-25-10-30' });
  });

  it('rejects other schemes, unknown routes and malformed links', () => {
    bad('https://code/new');
    bad('flexcrew://settings');
    bad('flexcrew://code');
    bad('flexcrew://code/new/extra');
    bad('flexcrew://code/delete');
    bad('flexcrew://chat');
    bad('flexcrew://chat/a/b');
    bad('not a url');
    bad('');
    bad(undefined);
    bad(42);
  });

  it('rejects unknown and repeated parameters', () => {
    bad('flexcrew://code/new?send=1');
    bad('flexcrew://code/new?q=a&q=b');
    bad('flexcrew://code/new?folder=%2Fa&folder=%2Fb');
    bad('flexcrew://chat/code-1?q=hi');
  });

  it('rejects relative folders and control characters', () => {
    bad('flexcrew://code/new?folder=..%2F..%2Fetc');
    bad('flexcrew://code/new?folder=app');
    bad('flexcrew://code/new?folder=%2Ftmp%2Fa%00b');
    bad('flexcrew://code/new?folder=%2Ftmp%2Fa%0Ab');
    bad('flexcrew://code/new?q=bad%1Bescape');
  });

  it('rejects chat names that are not plain session names', () => {
    bad('flexcrew://chat/..');
    bad('flexcrew://chat/%2E%2E%2Fsecret');
    bad('flexcrew://chat/a%20b');
    bad('flexcrew://chat/-leading');
  });

  it('rejects over-long values instead of truncating them', () => {
    bad(`flexcrew://code/new?q=${'a'.repeat(DEEP_LINK_LIMITS.prompt + 1)}`);
    bad(`flexcrew://code/new?folder=%2F${'a'.repeat(DEEP_LINK_LIMITS.folder)}`);
    bad(`flexcrew://chat/${'a'.repeat(DEEP_LINK_LIMITS.sessionName + 1)}`);
    bad(`flexcrew://code/new?q=${'a'.repeat(DEEP_LINK_LIMITS.url)}`);
    expect(ok(`flexcrew://code/new?q=${'a'.repeat(DEEP_LINK_LIMITS.prompt)}`).kind).toBe('new-code');
  });

  it('rejects credentials, ports and fragments', () => {
    bad('flexcrew://user:pw@code/new');
    bad('flexcrew://code:8080/new');
    bad('flexcrew://code/new#frag');
  });
});

describe('issue links', () => {
  it('parses a folder and an issue number', () => {
    expect(ok('flexcrew://issue?folder=%2Fwork%2Fapp&number=42')).toEqual({ kind: 'issue', folder: '/work/app', number: 42 });
  });
  it('rejects a missing folder, a bad number, extras and relative folders', () => {
    for (const bad of [
      'flexcrew://issue', 'flexcrew://issue?number=3', 'flexcrew://issue?folder=%2Fa',
      'flexcrew://issue?folder=%2Fa&number=0', 'flexcrew://issue?folder=%2Fa&number=-1', 'flexcrew://issue?folder=%2Fa&number=1.5',
      'flexcrew://issue?folder=%2Fa&number=1234567890', 'flexcrew://issue?folder=a&number=1',
      'flexcrew://issue?folder=%2Fa&number=1&q=x', 'flexcrew://issue?folder=%2Fa&number=1&number=2', 'flexcrew://issue/x?folder=%2Fa&number=1',
    ]) expect(parseDeepLink(bad).ok, bad).toBe(false);
  });
});

describe('findDeepLinkArgument', () => {
  it('finds the link among command-line arguments', () => {
    expect(findDeepLinkArgument(['FlexCrew.exe', '--flag', 'flexcrew://chat/code-1'])).toBe('flexcrew://chat/code-1');
    expect(findDeepLinkArgument(['FlexCrew.exe', '--flag'])).toBeUndefined();
  });
});

describe('network paths in a deep link', () => {
  it('refuses a UNC-style folder, so nothing contacts that host before the user has agreed', () => {
    for (const folder of ['//attacker/share', '\\\\attacker\\share']) {
      expect(parseDeepLink(`flexcrew://code/new?folder=${encodeURIComponent(folder)}`)).toMatchObject({ ok: false });
    }
    expect(parseDeepLink(`flexcrew://code/new?folder=${encodeURIComponent('/Users/me/project')}`)).toMatchObject({ ok: true });
  });
});


describe('parseDeepLink: auth callback', () => {
  const code = 'c'.repeat(43);
  const state = 's'.repeat(24);
  it('parses a callback and rejects anything extra or malformed', () => {
    expect(ok(`flexcrew://auth/callback?code=${code}&state=${state}`)).toEqual({ kind: 'auth-callback', code, state });
    bad(`flexcrew://auth/callback?code=${code}`);
    bad(`flexcrew://auth/callback?code=${code}&state=${state}&x=1`);
    bad(`flexcrew://auth/callback?code=${code}&code=${code}&state=${state}`);
    bad(`flexcrew://auth/callback?code=bad!&state=${state}`);
    bad(`flexcrew://auth/other?code=${code}&state=${state}`);
    bad(`flexcrew://auth?code=${code}&state=${state}`);
  });
});
