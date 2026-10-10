import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionUsageStore } from '../../../src/services/budget/sessionUsageStore.js';

let folder: string;
let file: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-session-usage-'));
  file = path.join(folder, 'usage', 'sessions.json');
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('SessionUsageStore', () => {
  it('reports zero for a chat that has used nothing', () => {
    expect(new SessionUsageStore(file).get('code-a')).toEqual({ tokens: 0, usd: 0 });
  });

  it('keeps each chat\'s total across a restart', () => {
    const store = new SessionUsageStore(file);
    store.set('code-a', { tokens: 1200, usd: 0.4 });
    store.set('code-b', { tokens: 10, usd: 0.01 });
    store.set('code-a', { tokens: 2000, usd: 0.7 });

    const afterRestart = new SessionUsageStore(file);
    expect(afterRestart.get('code-a')).toEqual({ tokens: 2000, usd: 0.7 });
    expect(afterRestart.get('code-b')).toEqual({ tokens: 10, usd: 0.01 });
  });

  it('forgets a deleted chat', () => {
    const store = new SessionUsageStore(file);
    store.set('code-a', { tokens: 5, usd: 0 });
    store.forget('code-a');
    expect(new SessionUsageStore(file).get('code-a')).toEqual({ tokens: 0, usd: 0 });
  });

  it('ignores a corrupt file and malformed entries', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    expect(new SessionUsageStore(file).get('code-a')).toEqual({ tokens: 0, usd: 0 });

    fs.writeFileSync(file, JSON.stringify({ good: { tokens: 3, usd: 0.1 }, negative: { tokens: -1, usd: 0 }, text: 'x', missing: { tokens: 1 }, ['n'.repeat(300)]: { tokens: 1, usd: 0 } }));
    const store = new SessionUsageStore(file);
    expect(store.get('good')).toEqual({ tokens: 3, usd: 0.1 });
    for (const name of ['negative', 'text', 'missing', 'n'.repeat(300)]) expect(store.get(name)).toEqual({ tokens: 0, usd: 0 });
  });

  it('refuses to record a malformed total', () => {
    const store = new SessionUsageStore(file);
    store.set('code-a', { tokens: 5, usd: 0.1 });
    store.set('code-a', { tokens: Number.NaN, usd: 0 });
    store.set('', { tokens: 1, usd: 0 });
    expect(store.get('code-a')).toEqual({ tokens: 5, usd: 0.1 });
  });

  it('drops the chats used longest ago once it holds too many', () => {
    const store = new SessionUsageStore(file);
    for (let index = 0; index < 501; index++) store.set(`code-${index}`, { tokens: 1, usd: 0 });
    // Using code-1 again makes it recent, so the next one out is code-2.
    store.set('code-1', { tokens: 2, usd: 0 });
    store.set('code-new', { tokens: 1, usd: 0 });
    const afterRestart = new SessionUsageStore(file);
    expect(afterRestart.get('code-0').tokens).toBe(0);
    expect(afterRestart.get('code-2').tokens).toBe(0);
    expect(afterRestart.get('code-1').tokens).toBe(2);
    expect(afterRestart.get('code-new').tokens).toBe(1);
  });
});
