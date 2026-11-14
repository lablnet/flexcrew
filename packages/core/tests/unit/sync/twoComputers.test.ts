import { describe, expect, it } from 'vitest';
import { GapError, LeaseHeldError, SyncEngine, type ChatSyncState, type RemoteChat, type SyncHistory, type SyncRemote, type SyncStateStore } from '../../../src/services/sync/syncEngine.js';
import type { RemoteMessage } from '../../../src/services/sync/applyDownload.js';
import type { SerializedMessage } from '../../../src/types/session.js';

/** One cloud shared by two computers, with the server's rules: one writer through a lease, uploads continue from the tail. */
class Cloud {
  chat: RemoteChat = { id: 'r1', title: 'T', syncKey: 'chat-1', origin: 'desktop', metaRev: 0, updatedAt: '2026-12-05T10:00:00Z', tailClientId: null };
  messages: RemoteMessage[] = [];
  lease: string | null = null;
  tail() { return this.messages.at(-1)?.clientId ?? null; }
  remoteFor(device: string): SyncRemote {
    return {
      upsertChat: async () => ({ ...this.chat, tailClientId: this.tail() }),
      listChanged: async () => [{ ...this.chat, tailClientId: this.tail() }],
      acquireLease: async (_id, takeOver) => { if (this.lease && this.lease !== device && !takeOver) throw new LeaseHeldError(); this.lease = device; },
      releaseLease: async () => { if (this.lease === device) this.lease = null; },
      deleteChat: async () => undefined,
      append: async (_id, after, batch) => {
        if (this.lease !== device) throw new Error('lease_required');
        const known = new Set(this.messages.map((m) => m.clientId));
        const fresh = (batch as Array<{ clientId: string; role: string; content: string }>).filter((m) => !known.has(m.clientId));
        if (fresh.length && after !== this.tail()) throw new GapError(this.tail());
        for (const m of fresh) this.messages.push({ seq: this.messages.length + 1, id: `row-${this.messages.length + 1}`, clientId: m.clientId, role: m.role, content: m.content, createdAt: '2026-12-05T10:00:00Z' });
      },
      messagesAfter: async (_id, after) => this.messages.filter((m) => m.seq > after),
    };
  }
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const msg = (type: 'human' | 'ai', content: string, n: number): SerializedMessage => ({ type, content, additional_kwargs: { flexcrew_message_id: uuid(n) } });

/** One computer: its own copy of the chat and its own sync memory. */
function computer(cloud: Cloud, device: string) {
  const chats = new Map<string, SerializedMessage[]>();
  const states = new Map<string, ChatSyncState>();
  let cursor: string | null = null;
  const history: SyncHistory = {
    read: (k) => chats.get(k) ?? null,
    append: (k, m) => { const c = chats.get(k); if (!c) return 'missing'; c.push(...m); return 'ok'; },
    createFromCloud: (k, _t, m) => { if (chats.has(k)) return false; chats.set(k, [...m]); return true; },
  };
  const state: SyncStateStore = { get: (k) => states.get(k), set: (k, s) => { states.set(k, s); }, find: (id) => [...states.entries()].find(([, s]) => s.remoteId === id)?.[0], cursor: () => cursor, setCursor: (v) => { cursor = v; } };
  const engine = new SyncEngine({ remote: cloud.remoteFor(device), history, state });
  const words = () => (chats.get('chat-1') ?? []).map((m) => m.content);
  /** What the app does for a chat: bring the cloud's words down, then send what is new. */
  const round = async () => { await engine.pull('chat-1'); return engine.push('chat-1', 'T'); };
  return { engine, chats, states, words, round };
}

/** A starts the chat, uploads it, and B picks it up: both now have it open. */
async function bothHaveIt() {
  const cloud = new Cloud();
  const a = computer(cloud, 'A');
  a.chats.set('chat-1', [msg('human', 'hello', 1), msg('ai', 'hi there', 2)]);
  await a.round();
  const b = computer(cloud, 'B');
  expect(await b.engine.discover(() => true)).toEqual(['chat-1']);
  return { cloud, a, b };
}

describe('two computers with the same chat open', () => {
  it('start from the same words', async () => {
    const { a, b } = await bothHaveIt();
    expect(b.words()).toEqual(a.words());
  });

  it('take turns: each computer\'s message reaches the other, once, in order', async () => {
    const { a, b } = await bothHaveIt();
    b.chats.get('chat-1')!.push(msg('human', 'from B', 3));
    expect(await b.round()).toBe('synced');
    expect(await a.round()).toBe('synced');
    expect(a.words()).toEqual(['hello', 'hi there', 'from B']);
    a.chats.get('chat-1')!.push(msg('ai', 'from A', 4));
    await a.round(); await b.round();
    expect(b.words()).toEqual(['hello', 'hi there', 'from B', 'from A']);
    await a.round(); await b.round(); // nothing new: nothing doubles
    expect(a.words()).toEqual(b.words());
    expect(a.words()).toHaveLength(4);
  });

  it('while one holds the chat, the other waits and is not refused for good', async () => {
    const { cloud, a, b } = await bothHaveIt();
    cloud.lease = 'A';
    b.chats.get('chat-1')!.push(msg('human', 'from B', 3));
    expect(await b.round()).toBe('held-elsewhere');
    expect(cloud.messages.map((m) => m.content)).toEqual(['hello', 'hi there']);
    cloud.lease = null; // A finished its turn
    expect(await b.round()).toBe('synced');
    await a.round();
    expect(a.words()).toEqual(b.words());
  });

  it('both write before either has synced: both messages end up in the cloud once, and both computers agree on the words', async () => {
    const { cloud, a, b } = await bothHaveIt();
    a.chats.get('chat-1')!.push(msg('human', 'A says', 3));
    b.chats.get('chat-1')!.push(msg('human', 'B says', 4));
    expect(await a.round()).toBe('synced');
    expect(await b.round()).toBe('synced');
    expect(cloud.messages.map((m) => m.content).sort()).toEqual(['A says', 'B says', 'hello', 'hi there']);
    expect(new Set(cloud.messages.map((m) => m.clientId)).size).toBe(cloud.messages.length);
    expect(await a.round()).toBe('synced');
    expect([...a.words()].sort()).toEqual([...b.words()].sort());
    expect(a.words()).toHaveLength(4);
    expect(b.words()).toHaveLength(4);
  });

  it('a computer that did not download the other\'s message yet still uploads its own after it (no false "needs resync")', async () => {
    const { cloud, a, b } = await bothHaveIt();
    a.chats.get('chat-1')!.push(msg('human', 'A says', 3));
    await a.round();
    b.chats.get('chat-1')!.push(msg('human', 'B says', 4));
    expect(await b.engine.push('chat-1', 'T')).toBe('synced'); // pushed without pulling first, as when the chat was busy
    expect(cloud.messages.map((m) => m.content)).toEqual(['hello', 'hi there', 'A says', 'B says']);
    await b.round(); await a.round();
    expect([...a.words()].sort()).toEqual([...b.words()].sort());
  });
});
