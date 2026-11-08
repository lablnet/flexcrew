import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { DesktopSignIn, SIGN_IN_TTL_MS, SignInConfigError, connectUrl } from '../../../src/services/sync/desktopSignIn.js';

const make = (over: { webUrl?: string; exchange?: ReturnType<typeof vi.fn>; now?: () => number } = {}) => {
  const exchange = over.exchange ?? vi.fn(async () => ({ token: 'fcd_x', expiresAt: '2027-01-01T00:00:00Z' }));
  let n = 0;
  const signIn = new DesktopSignIn({ webUrl: over.webUrl ?? 'https://app.example.com', exchange, deviceName: 'My Mac', now: over.now,
    random: (bytes) => Buffer.alloc(bytes, ++n) });
  return { signIn, exchange };
};
const params = (url: string) => new URL(url).searchParams;

describe('DesktopSignIn', () => {
  it('opens the web connect page with a hashed challenge and a state, never the verifier', () => {
    const { signIn } = make();
    const url = signIn.begin();
    expect(url.startsWith('https://app.example.com/desktop/connect?')).toBe(true);
    expect(params(url).get('challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(params(url).get('state')).toBeTruthy();
    expect(signIn.waiting).toBe(true);
  });
  it('exchanges the code with the verifier that matches the challenge, once', async () => {
    const { signIn, exchange } = make();
    const url = signIn.begin();
    const state = params(url).get('state')!;
    const result = await signIn.complete('code-123', state);
    expect(result).toEqual({ status: 'signed-in', token: { token: 'fcd_x', expiresAt: '2027-01-01T00:00:00Z' } });
    const [code, verifier, device] = exchange.mock.calls[0]!;
    expect([code, device]).toEqual(['code-123', 'My Mac']);
    expect(createHash('sha256').update(verifier as string).digest('base64url')).toBe(params(url).get('challenge'));
    expect(await signIn.complete('code-123', state)).toEqual({ status: 'ignored' });
    expect(signIn.waiting).toBe(false);
  });
  it('ignores a wrong state and keeps waiting for the real one', async () => {
    const { signIn, exchange } = make();
    const state = params(signIn.begin()).get('state')!;
    expect(await signIn.complete('c', 'wrong-state-wrong-state')).toEqual({ status: 'ignored' });
    expect(exchange).not.toHaveBeenCalled();
    expect((await signIn.complete('c', state)).status).toBe('signed-in');
  });
  it('ignores a callback when nothing was started, after cancel, or after the time ran out', async () => {
    const { signIn } = make();
    expect(await signIn.complete('c', 's')).toEqual({ status: 'ignored' });
    const state = params(signIn.begin()).get('state')!;
    signIn.cancel();
    expect(await signIn.complete('c', state)).toEqual({ status: 'ignored' });
    let t = 1000;
    const timed = make({ now: () => t });
    const s2 = params(timed.signIn.begin()).get('state')!;
    t += SIGN_IN_TTL_MS + 1;
    expect(await timed.signIn.complete('c', s2)).toEqual({ status: 'ignored' });
  });
  it('a newer sign-in replaces the older one', async () => {
    const { signIn } = make();
    const first = params(signIn.begin()).get('state')!;
    const second = params(signIn.begin()).get('state')!;
    expect(await signIn.complete('c', first)).toEqual({ status: 'ignored' });
    expect((await signIn.complete('c', second)).status).toBe('signed-in');
  });
  it('reports a failed exchange and does not stay signed in', async () => {
    const { signIn } = make({ exchange: vi.fn(async () => { throw new Error('This sign-in link expired.'); }) });
    const state = params(signIn.begin()).get('state')!;
    expect(await signIn.complete('c', state)).toEqual({ status: 'failed', message: 'This sign-in link expired.' });
    expect(signIn.waiting).toBe(false);
  });
  it('only opens https pages (http only on this computer)', () => {
    expect(() => connectUrl('http://evil.example.com', 'c', 's')).toThrow(SignInConfigError);
    expect(() => connectUrl('https://user:pw@app.example.com', 'c', 's')).toThrow(SignInConfigError);
    expect(() => connectUrl('nonsense', 'c', 's')).toThrow(SignInConfigError);
    expect(connectUrl('http://localhost:5173/anything', 'c', 's').startsWith('http://localhost:5173/desktop/connect?')).toBe(true);
  });
});
