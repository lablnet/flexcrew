import { deserializeMessages } from '@flexcrew/core/services/session/messageSerializer.js';
import type { SyncSessions } from './syncHistory.js';
import { describe, expect, it } from 'vitest';
import { createSyncHistory } from './syncHistory.js';

type Msgs = Awaited<ReturnType<SyncSessions['load']>> & object;
const chat = (...items: Array<[string, string]>): Msgs => deserializeMessages(items.map(([type, content]) => ({ type, content })));

function sessions(initial: Record<string, Msgs> = {}) {
  const store = new Map(Object.entries(initial));
  return { store, api: {
    load: (n: string) => store.get(n) ?? null,
    save: (n: string, m: Msgs) => { store.set(n, m); },
    importSession: (n: string, m: Msgs) => { if (store.has(n)) return false; store.set(n, m); return true; },
  } };
}

describe('sync history adapter', () => {
  it('reads a stored chat as serialized messages', async () => {
    const s = sessions({ 'chat-1': chat(['human', 'hi'], ['ai', 'hello']) });
    const read = await createSyncHistory({ sessions: s.api, isLoaded: () => false, appendLoaded: () => 'missing' }).read('chat-1');
    expect(read?.map((m) => [m.type, m.content])).toEqual([['human', 'hi'], ['ai', 'hello']]);
    expect(await createSyncHistory({ sessions: s.api, isLoaded: () => false, appendLoaded: () => 'missing' }).read('nope')).toBeNull();
  });
  it('appends to a chat nobody has open, and hands a loaded chat to its host', async () => {
    const s = sessions({ 'chat-1': chat(['human', 'hi']) });
    const added = [{ type: 'ai', content: 'from web', additional_kwargs: { flexcrew_message_id: 'x' } }];
    expect(await createSyncHistory({ sessions: s.api, isLoaded: () => true, appendLoaded: () => 'busy' }).append('chat-1', added)).toBe('busy');
    const handed: string[] = [];
    const loaded = createSyncHistory({ sessions: s.api, isLoaded: () => true, appendLoaded: (name, messages) => { handed.push(`${name}:${messages.length}`); return 'ok'; } });
    expect(await loaded.append('chat-1', added)).toBe('ok');
    expect(handed).toEqual(['chat-1:1']);
    expect(s.store.get('chat-1')).toHaveLength(1);
    expect(await createSyncHistory({ sessions: s.api, isLoaded: () => false, appendLoaded: () => 'missing' }).append('chat-1', added)).toBe('ok');
    expect(s.store.get('chat-1')).toHaveLength(2);
    expect(await createSyncHistory({ sessions: s.api, isLoaded: () => false, appendLoaded: () => 'missing' }).append('gone', added)).toBe('missing');
  });
  it('creates a cloud-born chat once', async () => {
    const s = sessions();
    const h = createSyncHistory({ sessions: s.api, isLoaded: () => false, appendLoaded: () => 'missing' });
    const msgs = [{ type: 'human', content: 'q' }];
    expect(await h.createFromCloud('chat-cloud-1', 'T', msgs, '2026-12-05T00:00:00Z')).toBe(true);
    expect(await h.createFromCloud('chat-cloud-1', 'T', msgs, '2026-12-05T00:00:00Z')).toBe(false);
  });
  it('says busy when the chat was opened while the messages were being saved', async () => {
    const s = sessions({ 'chat-1': chat(['human', 'hi']) });
    let calls = 0;
    const history = createSyncHistory({ sessions: s.api, isLoaded: () => calls++ > 0, appendLoaded: () => 'ok' });
    expect(await history.append('chat-1', [{ type: 'ai', content: 'late', additional_kwargs: { flexcrew_message_id: 'y' } }])).toBe('busy');
  });
});
