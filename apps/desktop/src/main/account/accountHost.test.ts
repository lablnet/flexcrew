import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DesktopSignIn } from '@flexcrew/core/services/sync/desktopSignIn.js';
import { createAccountHost, type AccountVault } from './accountHost.js';

function fakeVault(available = true): AccountVault & { items: Map<string, string> } {
  const items = new Map<string, string>();
  let n = 0;
  return { items, available: () => available, put: (s) => { const id = `id${++n}`; items.set(id, s); return id; }, get: (id) => (id ? items.get(id) : undefined), remove: (id) => { if (id) items.delete(id); } };
}

function setup(over: { vault?: ReturnType<typeof fakeVault>; opened?: boolean; fetchImpl?: typeof fetch; now?: () => number } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'acct-'));
  const vault = over.vault ?? fakeVault();
  const urls: string[] = [];
  const events: unknown[] = [];
  const fetchImpl = over.fetchImpl ?? (vi.fn(async (url: string) => (String(url).endsWith('/api/auth/me') ? new Response(JSON.stringify({ email: 'me@example.com' })) : new Response(null, { status: 204 }))) as unknown as typeof fetch);
  const signIn = new DesktopSignIn({
    webUrl: 'https://app.example.com', deviceName: 'Mac', now: over.now,
    exchange: async () => ({ token: 'fcd_secret', expiresAt: '2099-01-01T00:00:00Z' }),
  });
  const host = createAccountHost({
    file: join(dir, 'account.json'), vault, signIn, apiUrl: 'https://api.example.com', fetch: fetchImpl, now: over.now,
    openBrowser: async (url) => { urls.push(url); return over.opened ?? true; }, changed: (s) => events.push(s),
  });
  return { host, vault, urls, events, file: join(dir, 'account.json'), fetchImpl };
}
const stateOf = (url: string) => new URL(url).searchParams.get('state')!;

describe('account host', () => {
  it('starts signed out, opens the browser and waits', async () => {
    const { host, urls } = setup();
    expect(host.state()).toMatchObject({ configured: true, signedIn: false, waiting: false });
    const s = await host.start();
    expect(s.waiting).toBe(true);
    expect(urls[0]).toContain('https://app.example.com/desktop/connect?');
  });
  it('signs in when the browser comes back, keeps the token only in the vault, and tells the windows', async () => {
    const { host, vault, urls, events, file } = setup();
    await host.start();
    expect(await host.complete('code-code-code-code-code', stateOf(urls[0]!))).toBe(true);
    expect(host.state()).toMatchObject({ signedIn: true, email: 'me@example.com', waiting: false });
    expect(host.token()).toBe('fcd_secret');
    expect([...vault.items.values()]).toEqual(['fcd_secret']);
    expect(readFileSync(file, 'utf8')).not.toContain('fcd_secret');
    expect(events.length).toBeGreaterThan(0);
  });
  it('ignores a callback it did not ask for', async () => {
    const { host } = setup();
    expect(await host.complete('code-code-code-code-code', 'x'.repeat(24))).toBe(false);
    expect(host.state().signedIn).toBe(false);
  });
  it('refuses to start when the keyring is missing, and reports a browser that would not open', async () => {
    expect((await setup({ vault: fakeVault(false) }).host.start()).error).toMatch(/keyring/);
    const closed = setup({ opened: false });
    const s = await closed.host.start();
    expect(s.error).toMatch(/browser/);
    expect(s.waiting).toBe(false);
  });
  it('signs out: tells the server, forgets the token and keeps working offline', async () => {
    const { host, vault, urls, fetchImpl } = setup();
    await host.start();
    await host.complete('code-code-code-code-code', stateOf(urls[0]!));
    await host.signOut();
    expect(host.state().signedIn).toBe(false);
    expect(vault.items.size).toBe(0);
    expect(host.token()).toBeUndefined();
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls.some(([u]) => String(u).endsWith('/api/desktop-auth/logout'))).toBe(true);

    const offline = setup({ fetchImpl: vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch });
    await offline.host.start();
    await offline.host.complete('code-code-code-code-code', stateOf(offline.urls[0]!));
    await expect(offline.host.signOut()).resolves.toMatchObject({ signedIn: false });
  });
  it('treats an expired token as signed out', async () => {
    let t = Date.parse('2098-12-31T00:00:00Z');
    const { host, urls } = setup({ now: () => t });
    await host.start();
    await host.complete('code-code-code-code-code', stateOf(urls[0]!));
    expect(host.state().signedIn).toBe(true);
    t = Date.parse('2099-01-02T00:00:00Z');
    expect(host.state().signedIn).toBe(false);
  });
});
