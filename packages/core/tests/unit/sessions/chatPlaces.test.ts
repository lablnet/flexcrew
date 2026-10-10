import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CHAT_PLACE_LIMITS, ChatPlaceStore } from '../../../src/services/sessions/chatPlaces.js';

let dir: string;
let file: string;
let store: ChatPlaceStore;
const folder = (name: string) => path.join(os.tmpdir(), name);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-places-'));
  file = path.join(dir, 'nested', 'chat-places.json');
  store = new ChatPlaceStore(file);
});
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('ChatPlaceStore', () => {
  it('reads nothing from a missing file', () => {
    expect(store.all()).toEqual({});
    expect(store.get('code-1')).toBeNull();
  });

  it('remembers a folder and a parent for a chat', () => {
    store.setFolder('code-1', folder('shop'));
    store.setParent('code-2', 'code-1');
    store.setFolder('code-2', folder('shop'));
    expect(new ChatPlaceStore(file).all()).toEqual({
      'code-1': { folder: folder('shop') },
      'code-2': { parent: 'code-1', folder: folder('shop') },
    });
  });

  it('does not write again when nothing changed', () => {
    store.setFolder('code-1', folder('shop'));
    const before = fs.statSync(file).mtimeMs;
    fs.utimesSync(file, new Date(0), new Date(0));
    store.setFolder('code-1', folder('shop'));
    expect(fs.statSync(file).mtimeMs).not.toBe(before);
    expect(fs.statSync(file).mtimeMs).toBe(0);
  });

  it('refuses a relative folder, an empty name and a chat as its own parent', () => {
    expect(() => store.setFolder('code-1', 'relative/shop')).toThrow();
    expect(() => store.setFolder('', folder('shop'))).toThrow();
    expect(() => store.setParent('code-1', 'code-1')).toThrow();
  });

  it('removes a chat and unlinks the chats forked from it', () => {
    store.setFolder('code-1', folder('shop'));
    store.setParent('code-2', 'code-1');
    store.setFolder('code-2', folder('shop'));
    store.setParent('code-3', 'code-1');
    store.remove('code-1');
    expect(store.all()).toEqual({ 'code-2': { folder: folder('shop') } });
  });

  it('drops entries that are not valid and sets a damaged file aside', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ a: { folder: 'relative' }, b: { folder: folder('ok'), parent: 'b' }, c: 'text', d: { parent: 7 } }));
    expect(store.all()).toEqual({ b: { folder: folder('ok') } });
    fs.writeFileSync(file, '{not json');
    expect(store.all()).toEqual({});
    expect(fs.readdirSync(path.dirname(file)).some(name => name !== 'chat-places.json')).toBe(true);
  });

  it('keeps only the newest entries past the cap', () => {
    const many: Record<string, { folder: string }> = {};
    for (let i = 0; i < CHAT_PLACE_LIMITS.entries; i++) many[`code-${i}`] = { folder: folder('shop') };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(many));
    store.setFolder('code-new', folder('shop'));
    const all = store.all();
    expect(Object.keys(all)).toHaveLength(CHAT_PLACE_LIMITS.entries);
    expect(all['code-0']).toBeUndefined();
    expect(all['code-new']).toEqual({ folder: folder('shop') });
  });
});
