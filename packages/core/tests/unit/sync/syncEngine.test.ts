import { describe, expect, it } from 'vitest';
import { GapError, LeaseHeldError, OfflineError, SyncEngine, type ChatSyncState, type RemoteChat, type SyncHistory, type SyncRemote, type SyncStateStore } from '../../../src/services/sync/syncEngine.js';
import type { RemoteMessage } from '../../../src/services/sync/applyDownload.js';
import type { SerializedMessage } from '../../../src/types/session.js';

const msg = (type: string, content: string, id: string): SerializedMessage => ({ type, content, additional_kwargs: { flexcrew_message_id: id } });
const chat = (id: string, over: Partial<RemoteChat> = {}): RemoteChat => ({ id, title: 't', syncKey: null, origin: 'web', metaRev: 0, updatedAt: '2026-12-05T10:00:00Z', tailClientId: null, ...over });

function setup() {
  const sent: Array<{ after: string | null; messages: Array<{ clientId: string; content: string }> }> = [];
  const remoteMessages: RemoteMessage[] = [];
  const log: string[] = [];
  const faults: { lease?: Error; append?: Error[]; list?: Error } = {};
  const remote: SyncRemote = {
    upsertChat: async (i) => { log.push('upsert'); return chat('r1', { syncKey: i.syncKey, origin: 'desktop' }); },
    listChanged: async () => { if (faults.list) throw faults.list; return remoteChats; },
    acquireLease: async () => { log.push('lease'); if (faults.lease) throw faults.lease; },
    releaseLease: async () => { log.push('release'); },
    deleteChat: async () => undefined,
    append: async (_id, after, messages) => { const f = faults.append?.shift(); if (f) throw f; sent.push({ after, messages: messages as never }); },
    messagesAfter: async (_id, after) => remoteMessages.filter((m) => m.seq > after),
  };
  const remoteChats: RemoteChat[] = [];
  const chats = new Map<string, SerializedMessage[]>();
  const busy = new Set<string>();
  const history: SyncHistory = {
    read: (k) => chats.get(k) ?? null,
    append: (k, m) => { if (busy.has(k)) return 'busy'; const c = chats.get(k); if (!c) return 'missing'; c.push(...m); return 'ok'; },
    createFromCloud: (k, _t, m) => { if (chats.has(k)) return false; chats.set(k, [...m]); return true; },
  };
  const states = new Map<string, ChatSyncState>();
  let cursor: string | null = null;
  const state: SyncStateStore = {
    get: (k) => states.get(k), set: (k, s) => { states.set(k, s); },
    find: (id) => [...states.entries()].find(([, s]) => s.remoteId === id)?.[0], cursor: () => cursor, setCursor: (v) => { cursor = v; },
  };
  return { engine: new SyncEngine({ remote, history, state }), sent, chats, busy, states, remoteMessages, remoteChats, faults, log, state };
}

describe('SyncEngine.push', () => {
  it('creates the cloud chat, takes the lease, uploads in order and releases', async () => {
    const t = setup();
    t.chats.set('code-1', [msg('human', 'hi', 'a'), msg('ai', 'hello', 'b')]);
    expect(await t.engine.push('code-1', 'Title')).toBe('synced');
    expect(t.log).toEqual(['upsert', 'lease', 'release']);
    expect(t.sent[0]!.messages.map((m) => m.content)).toEqual(['hi', 'hello']);
    expect(t.states.get('code-1')).toMatchObject({ remoteId: 'r1', status: 'synced' });
    expect(t.states.get('code-1')!.tailClientId).toBe(t.sent[0]!.messages[1]!.clientId);
  });
  it('uploads only what is new next time, and does not even lease when nothing changed', async () => {
    const t = setup();
    t.chats.set('c', [msg('human', 'one', 'a')]);
    await t.engine.push('c', 'T');
    t.log.length = 0;
    expect(await t.engine.push('c', 'T')).toBe('synced');
    expect(t.log).toEqual([]);
    t.chats.get('c')!.push(msg('ai', 'two', 'b'));
    await t.engine.push('c', 'T');
    expect(t.sent.at(-1)!.messages.map((m) => m.content)).toEqual(['two']);
  });
  it('replans once from the server tail after a gap', async () => {
    const t = setup();
    t.chats.set('c', [msg('human', 'one', 'a')]);
    t.faults.append = [new GapError(null)];
    expect(await t.engine.push('c', 'T')).toBe('synced');
    expect(t.sent).toHaveLength(1);
  });
  it('reports another device\'s lease, being offline, and a diverged history', async () => {
    const held = setup(); held.chats.set('c', [msg('human', 'x', 'a')]); held.faults.lease = new LeaseHeldError();
    expect(await held.engine.push('c', 'T')).toBe('held-elsewhere');
    const off = setup(); off.chats.set('c', [msg('human', 'x', 'a')]); off.faults.lease = new OfflineError();
    expect(await off.engine.push('c', 'T')).toBe('offline');
    const diverged = setup(); diverged.chats.set('c', [msg('human', 'x', 'a')]);
    await diverged.engine.push('c', 'T');
    diverged.chats.set('c', [msg('human', 'rewritten', 'z')]); // history no longer contains the server tail
    expect(await diverged.engine.push('c', 'T')).toBe('needs-resync');
  });
  it('always releases the lease, even when the upload fails', async () => {
    const t = setup(); t.chats.set('c', [msg('human', 'x', 'a')]); t.faults.append = [new Error('boom'), new Error('boom')];
    expect(await t.engine.push('c', 'T')).toBe('error');
    expect(t.log.at(-1)).toBe('release');
  });
});

describe('SyncEngine.resync', () => {
  async function diverged() {
    const t = setup(); t.chats.set('c', [msg('human', 'x', 'a')]);
    await t.engine.push('c', 'T');
    t.chats.set('c', [msg('human', 'rewritten', 'z')]);
    expect(await t.engine.push('c', 'T')).toBe('needs-resync');
    return t;
  }
  it('new-copy uploads under a new cloud name and leaves the old chat alone', async () => {
    const t = await diverged(); const before = t.sent.length;
    expect(await t.engine.resync('c', 'T', 'new-copy')).toBe('synced');
    expect(t.sent.length).toBe(before + 1);
    expect(t.sent.at(-1)!.after).toBeNull();
    expect(t.states.get('c')!.syncKey).toMatch(/^c~/);
  });
  it('replace deletes the old cloud copy first', async () => {
    const t = await diverged(); const deleted: string[] = [];
    (t.engine as unknown as { deps: { remote: SyncRemote } }).deps.remote.deleteChat = async (id) => { deleted.push(id); };
    expect(await t.engine.resync('c', 'T', 'replace')).toBe('synced');
    expect(deleted).toEqual(['r1']);
  });
  it('replace that cannot delete stays diverged and uploads nothing', async () => {
    const t = await diverged(); const before = t.sent.length;
    (t.engine as unknown as { deps: { remote: SyncRemote } }).deps.remote.deleteChat = async () => { throw new Error('web chat'); };
    expect(await t.engine.resync('c', 'T', 'replace')).toBe('needs-resync');
    expect(t.sent.length).toBe(before);
  });
  it('a diverged chat does not pull old cloud messages back', async () => {
    const t = await diverged(); t.remoteMessages.push({ seq: 5, id: 'm', clientId: null, role: 'user', content: 'old', createdAt: '2026-12-05T10:00:00Z' });
    expect(await t.engine.pull('c')).toBe('needs-resync');
    expect(t.chats.get('c')!.length).toBe(1);
  });
});

describe('SyncEngine.pull after a rewind', () => {
  it('does not take back a message this desktop uploaded and later rewound', async () => {
    const t = setup(); t.chats.set('c', [msg('human', 'x', 'a')]);
    await t.engine.push('c', 'T');
    t.remoteMessages.push({ seq: 1, id: 'm1', clientId: 'c1c1c1c1-0000-4000-8000-000000000000', role: 'user', content: 'x', createdAt: '2026-12-05T10:00:00Z' });
    t.chats.set('c', [msg('human', 'edited', 'z')]);
    expect(await t.engine.pull('c')).toBe('needs-resync');
    expect(t.chats.get('c')!.map((m) => m.content)).toEqual(['edited']);
  });
});

describe('SyncEngine.discover chats from another computer', () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  it('creates a chat under its own name, keeps the thread, and continues it', async () => {
    const t = setup();
    t.remoteChats.push(chat('r9', { syncKey: 'chat-laptop-1', origin: 'desktop', tailClientId: uuid(2) }));
    t.remoteMessages.push({ seq: 1, id: 'm1', clientId: uuid(1), role: 'user', content: 'from the laptop', createdAt: '2026-12-05T10:00:00Z' }, { seq: 2, id: 'm2', clientId: uuid(2), role: 'assistant', content: 'laptop reply', createdAt: '2026-12-05T10:00:01Z' });
    expect(await t.engine.discover(() => true)).toEqual(['chat-laptop-1']);
    expect(t.chats.get('chat-laptop-1')!.map((m) => m.content)).toEqual(['from the laptop', 'laptop reply']);
    t.chats.get('chat-laptop-1')!.push(msg('human', 'continued here', 'local-1'));
    expect(await t.engine.push('chat-laptop-1', 'T')).toBe('synced');
    expect(t.sent.at(-1)!.after).toBe(uuid(2));
    expect(t.sent.at(-1)!.messages.map((m) => m.content)).toEqual(['continued here']);
  });
  it('names a "new copy" chat with characters that are allowed here, and keeps its cloud name for uploads', async () => {
    const t = setup();
    t.remoteChats.push(chat('r8', { syncKey: 'code-1~abc', origin: 'desktop', tailClientId: uuid(1) }));
    t.remoteMessages.push({ seq: 1, id: 'm1', clientId: uuid(1), role: 'user', content: 'hi', createdAt: '2026-12-05T10:00:00Z' });
    expect(await t.engine.discover(() => true)).toEqual(['code-1-abc']);
    expect(t.states.get('code-1-abc')!.syncKey).toBe('code-1~abc');
  });
  it('leaves a chat this computer already syncs alone', async () => {
    const t = setup(); t.chats.set('chat-1', [msg('human', 'x', 'a')]);
    await t.engine.push('chat-1', 'T');
    t.remoteChats.push(chat('r1', { syncKey: 'chat-1', origin: 'desktop' }));
    expect(await t.engine.discover(() => true)).toEqual([]);
  });
});

describe('SyncEngine.pull', () => {
  it('appends new cloud messages and advances the cursor', async () => {
    const t = setup();
    t.chats.set('c', [msg('human', 'one', 'a')]);
    await t.engine.push('c', 'T');
    t.remoteMessages.push({ seq: 1, id: 'aaaaaaaa-0000-4000-8000-000000000001', clientId: null, role: 'assistant', content: 'from web', createdAt: '2026-12-05T10:00:00Z' });
    expect(await t.engine.pull('c')).toBe('synced');
    expect(t.chats.get('c')!.at(-1)).toMatchObject({ type: 'ai', content: 'from web' });
    expect(t.states.get('c')!.downloadCursor).toBe(1);
    await t.engine.pull('c');
    expect(t.chats.get('c')).toHaveLength(2);
  });
  it('leaves the cursor alone while the chat is open or working, so the next round gets it', async () => {
    const t = setup();
    t.chats.set('c', [msg('human', 'one', 'a')]);
    await t.engine.push('c', 'T');
    t.remoteMessages.push({ seq: 1, id: 'aaaaaaaa-0000-4000-8000-000000000001', clientId: null, role: 'assistant', content: 'later', createdAt: '2026-12-05T10:00:00Z' });
    t.busy.add('c');
    await t.engine.pull('c');
    expect(t.states.get('c')!.downloadCursor ?? 0).toBe(0);
    t.busy.clear();
    await t.engine.pull('c');
    expect(t.chats.get('c')!.at(-1)).toMatchObject({ content: 'later' });
  });
});

describe('SyncEngine.discover', () => {
  it('creates a local chat for a cloud-born chat the policy wants, once', async () => {
    const t = setup();
    t.remoteChats.push(chat('w1', { title: 'From web' }));
    t.remoteMessages.push({ seq: 1, id: 'bbbbbbbb-0000-4000-8000-000000000001', clientId: null, role: 'user', content: 'hello', createdAt: '2026-12-05T09:00:00Z' });
    expect(await t.engine.discover(() => true)).toEqual(['chat-cloud-w1']);
    expect(t.chats.get('chat-cloud-w1')).toHaveLength(1);
    expect(t.states.get('chat-cloud-w1')).toMatchObject({ choice: 'cloud', remoteId: 'w1', downloadCursor: 1 });
    expect(t.state.cursor()).toBe('2026-12-05T10:00:00Z');
    expect(await t.engine.discover(() => true)).toEqual([]);
  });
  it('skips chats the policy refuses and empty chats', async () => {
    const t = setup();
    t.remoteChats.push(chat('w1'), chat('own', { syncKey: 'code-1', origin: 'desktop' }), chat('w3'));
    t.remoteMessages.push({ seq: 1, id: 'bbbbbbbb-0000-4000-8000-000000000001', clientId: null, role: 'user', content: 'x', createdAt: '2026-12-05T09:00:00Z' });
    expect(await t.engine.discover((c) => c.id !== 'w1' && c.id !== 'own')).toEqual(['chat-cloud-w3']);
  });
  it('does nothing and does not throw when offline', async () => {
    const t = setup(); t.faults.list = new OfflineError();
    expect(await t.engine.discover(() => true)).toEqual([]);
  });
});
