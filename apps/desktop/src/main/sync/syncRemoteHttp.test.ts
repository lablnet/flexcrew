import { describe, expect, it, vi } from 'vitest';
import { GapError, LeaseHeldError, OfflineError, SignedOutError } from '@flexcrew/core/services/sync/syncEngine.js';
import { createHttpSyncRemote } from './syncRemoteHttp.js';

const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const remote = (fetch: typeof globalThis.fetch, extra: Partial<Parameters<typeof createHttpSyncRemote>[0]> = {}) =>
  createHttpSyncRemote({ apiUrl: 'https://api.example.com', token: () => 'tok', device: 'desktop-1', fetch, ...extra });

describe('createHttpSyncRemote', () => {
  it('sends the token and the device, and returns the chats', async () => {
    const fetch = vi.fn(async () => answer(200, { chats: [{ id: 'r1' }] }));
    expect(await remote(fetch).listChanged('2026-12-07T00:00:00Z')).toEqual([{ id: 'r1' }]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/api/sync/chats?since=2026-12-07T00%3A00%3A00Z');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });
  it('maps the server\'s answers to the errors the engine understands', async () => {
    await expect(remote(async () => answer(409, { error: { code: 'lease_held' } })).acquireLease('c', false)).rejects.toBeInstanceOf(LeaseHeldError);
    await expect(remote(async () => answer(409, { error: { code: 'gap', details: { tailClientId: 't1' } } })).append('c', null, [])).rejects.toMatchObject({ tailClientId: 't1' });
    await expect(remote(async () => answer(409, { error: { code: 'gap' } })).append('c', null, [])).rejects.toBeInstanceOf(GapError);
    await expect(remote(async () => answer(503)).listChanged(null)).rejects.toBeInstanceOf(OfflineError);
    await expect(remote(async () => { throw new TypeError('network'); }).listChanged(null)).rejects.toBeInstanceOf(OfflineError);
  });
  it('treats a rejected token as signed out and tells the app', async () => {
    const onUnauthorized = vi.fn();
    await expect(remote(async () => answer(401), { onUnauthorized }).listChanged(null)).rejects.toBeInstanceOf(SignedOutError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
    await expect(remote(async () => answer(200), { token: () => undefined }).listChanged(null)).rejects.toBeInstanceOf(SignedOutError);
  });
  it('gives up on a request that never answers instead of holding the sync round', async () => {
    const hung = ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => { init.signal?.addEventListener('abort', () => reject(init.signal?.reason)); })) as unknown as typeof globalThis.fetch;
    await expect(remote(hung, { timeoutMs: 20 }).listChanged(null)).rejects.toBeInstanceOf(OfflineError);
  });
});
