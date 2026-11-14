import { describe, expect, it, vi } from 'vitest';
import { ChatSyncService, type ChatSyncInfo } from '../../../src/services/sync/chatSyncService.js';
import type { ChatSyncState, SyncEngine } from '../../../src/services/sync/syncEngine.js';
import type { AgentMode } from '../../../src/types/agent.js';

function setup(over: { signedIn?: boolean; modes?: Record<string, AgentMode>; priv?: boolean } = {}) {
  const states = new Map<string, ChatSyncState>();
  const calls: string[] = [];
  const pending: Array<() => void> = [];
  const engine = {
    pull: vi.fn(async (k: string) => { calls.push(`pull:${k}`); return 'synced'; }),
    push: vi.fn(async (k: string) => { calls.push(`push:${k}`); states.set(k, { ...(states.get(k) ?? {}), status: 'synced' }); return 'synced'; }),
    discover: vi.fn(async () => [] as string[]),
  } as unknown as SyncEngine;
  const deleted: string[] = [];
  const changes: Array<[string, ChatSyncInfo]> = [];
  const service = new ChatSyncService({
    engine, remote: { deleteChat: async (id) => { deleted.push(id); } },
    state: { get: (k) => states.get(k), set: (k, s) => { states.set(k, s); }, find: () => undefined, cursor: () => null, setCursor: () => undefined, forget: (k) => { states.delete(k); } },
    signedIn: () => over.signedIn ?? true, isPrivate: () => over.priv ?? false, isRemote: () => false,
    modeOf: (n) => over.modes?.[n] ?? (n.startsWith('chat-') ? 'chat' : 'build'),
    chats: async () => [{ name: 'chat-1', title: 'A' }, { name: 'code-1', title: 'B' }, { name: 'chat-old', title: 'C', archived: true }],
    titleOf: async (n) => `title ${n}`, changed: (n, i) => { changes.push([n, i]); },
    schedule: (fn) => { pending.push(fn); return pending.length; }, cancel: () => undefined,
  });
  return { service, engine, states, calls, pending, deleted, changes };
}

describe('ChatSyncService', () => {
  it('syncs only chats the policy puts in the cloud', async () => {
    const t = setup();
    await t.service.syncAll();
    expect(t.calls).toEqual(['pull:chat-1', 'push:chat-1']); // code-1 stays on the device, archived chat skipped
    expect(t.service.info('code-1')).toMatchObject({ place: 'device', canChoose: true, status: null });
  });
  it('does nothing while signed out, and offers no switch', async () => {
    const t = setup({ signedIn: false });
    await t.service.syncAll();
    expect(t.calls).toEqual([]);
    expect(t.service.info('chat-1')).toMatchObject({ place: 'unavailable', canChoose: false });
  });
  it('never syncs a private-mode chat, even one the user switched on', async () => {
    const t = setup({ priv: true });
    t.states.set('code-1', { choice: 'cloud' });
    await t.service.syncAll();
    expect(t.calls).toEqual([]);
  });
  it('uploads once after a burst of finished turns, and not for a device-only chat', () => {
    const t = setup();
    t.service.turnEnded('chat-1'); t.service.turnEnded('chat-1'); t.service.turnEnded('code-1');
    expect(t.pending).toHaveLength(2); // two schedules for chat-1 (the first is cancelled), none for code-1
  });
  it('turning Sync with cloud on for a Code chat starts a sync; turning it off keeps or deletes the cloud copy', async () => {
    const t = setup();
    await t.service.setChoice('code-1', 'cloud');
    await vi.waitFor(() => expect(t.calls).toContain('push:code-1'));
    t.states.set('code-1', { choice: 'cloud', remoteId: 'r1', tailClientId: 'x', status: 'synced' });
    await t.service.setChoice('code-1', 'device');
    expect(t.states.get('code-1')).toMatchObject({ choice: 'device', remoteId: 'r1' });
    expect(t.deleted).toEqual([]);
    t.states.set('code-1', { choice: 'cloud', remoteId: 'r1' });
    await t.service.setChoice('code-1', 'device', { deleteCloudCopy: true });
    expect(t.deleted).toEqual(['r1']);
    expect(t.states.get('code-1')).toEqual({ choice: 'device' });
  });
  it('lets a plain Chat be switched to this device only', async () => {
    const t = setup();
    expect(t.service.info('chat-1').place).toBe('cloud');
    await t.service.setChoice('chat-1', 'device');
    expect(t.service.info('chat-1').place).toBe('device');
    await t.service.syncAll();
    expect(t.calls).toEqual([]);
  });
  it('takes chats from other computers only where the policy allows them here', async () => {
    const t = setup({ modes: { 'finance-9': 'finance' } });
    await t.service.syncAll();
    const wants = (t.engine.discover as unknown as { mock: { calls: Array<[(c: unknown) => boolean]> } }).mock.calls[0]![0];
    const remote = (syncKey: string | null, origin = 'desktop') => ({ id: 'r', title: 't', syncKey, origin, metaRev: 0, updatedAt: '', tailClientId: null });
    expect(wants(remote(null, 'web'))).toBe(true);
    expect(wants(remote('chat-laptop'))).toBe(true);
    expect(wants(remote('code-laptop'))).toBe(true); // the user opted that chat in on the other computer
    expect(wants(remote('finance-9'))).toBe(false); // finance never syncs
  });
  it('refuses to change a chat the policy rules out', async () => {
    const t = setup({ modes: { 'finance-1': 'finance' } });
    expect((await t.service.setChoice('finance-1', 'cloud')).place).toBe('unavailable');
    expect(t.states.has('finance-1')).toBe(false);
  });
  it('tells the windows when a chat\'s info changes', async () => {
    const t = setup();
    await t.service.setChoice('chat-1', 'device');
    expect(t.changes.at(-1)).toEqual(['chat-1', { place: 'device', canChoose: true, status: null }]);
  });
  it('does not bring chats down in private mode, so the cloud position is not moved past them', async () => {
    const t = setup({ priv: true });
    await t.service.syncAll();
    expect(t.engine.discover).not.toHaveBeenCalled();
  });
  it('never runs two syncs of one chat at once, and one failing does not stop the next', async () => {
    const t = setup();
    let active = 0; let most = 0;
    (t.engine.push as unknown as { mockImplementation(f: () => Promise<string>): void }).mockImplementation(async () => { active++; most = Math.max(most, active); await new Promise((r) => setTimeout(r, 5)); active--; return 'synced'; });
    await Promise.all([t.service.syncChat('chat-1'), t.service.syncChat('chat-1'), t.service.syncChat('chat-1')]);
    expect(most).toBe(1);
    (t.engine.pull as unknown as { mockImplementationOnce(f: () => Promise<string>): void }).mockImplementationOnce(async () => { throw new Error('boom'); });
    expect(await t.service.syncChat('chat-1')).toBeNull();
    expect(t.states.get('chat-1')).toMatchObject({ status: 'error' });
    expect(await t.service.syncChat('chat-1')).toBe('synced');
  });
  it('tells the windows about every chat again after the account changes', async () => {
    const t = setup();
    await t.service.announceAll();
    expect(t.changes.map(([name]) => name).sort()).toEqual(['chat-1', 'chat-old', 'code-1']);
  });
});
