import { describe, expect, it } from 'vitest';
import { desktopCallbackUrl, parseConnectRequest, safeNextPath } from './desktopConnect.js';

const challenge = 'a'.repeat(43);
const state = 's'.repeat(24);

describe('desktop connect', () => {
  it('accepts a well-formed request and rejects the rest', () => {
    expect(parseConnectRequest(`?challenge=${challenge}&state=${state}`)).toEqual({ challenge, state });
    expect(parseConnectRequest(`?challenge=short&state=${state}`)).toBeNull();
    expect(parseConnectRequest(`?challenge=${challenge}`)).toBeNull();
    expect(parseConnectRequest('')).toBeNull();
  });
  it('always hands the code to the flexcrew:// link', () => {
    const url = desktopCallbackUrl('co de', state);
    expect(url.startsWith('flexcrew://auth/callback?')).toBe(true);
    expect(new URL(url).searchParams.get('code')).toBe('co de');
  });
  it('only returns to same-site paths after sign-in', () => {
    expect(safeNextPath('/desktop/connect?challenge=x')).toBe('/desktop/connect?challenge=x');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil', 'javascript:1', '', null, undefined]) expect(safeNextPath(bad)).toBeNull();
  });
});
