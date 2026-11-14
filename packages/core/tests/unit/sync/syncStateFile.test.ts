import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileSyncState } from '../../../src/services/sync/syncStateFile.js';

const folder = () => mkdtempSync(join(tmpdir(), 'sync-state-'));

describe('fileSyncState', () => {
  it('starts empty when there is no file, and remembers what it is given', () => {
    const file = join(folder(), 'sync.json');
    const state = fileSyncState(file);
    expect(state.cursor()).toBeNull();
    state.set('chat-1', { remoteId: 'r1', choice: 'cloud' });
    state.setCursor('2026-12-07T10:00:00Z');
    const again = fileSyncState(file);
    expect(again.get('chat-1')).toMatchObject({ remoteId: 'r1' });
    expect(again.cursor()).toBe('2026-12-07T10:00:00Z');
  });

  it('keeps an unreadable file aside instead of overwriting it', () => {
    const dir = folder();
    const file = join(dir, 'sync.json');
    writeFileSync(file, '{ not json');
    const state = fileSyncState(file);
    expect(state.get('chat-1')).toBeUndefined();
    state.set('chat-1', { choice: 'device' });
    const kept = readdirSync(dir).filter((name) => name.includes('unreadable'));
    expect(kept).toHaveLength(1);
    expect(readFileSync(join(dir, kept[0]!), 'utf8')).toBe('{ not json');
  });

  it('forgets the first account\'s cloud ids when another account signs in, and keeps its chats on the device', () => {
    const file = join(folder(), 'sync.json');
    const state = fileSyncState(file);
    expect(state.claim('a@example.com')).toBe(false);
    state.set('chat-1', { remoteId: 'r1', choice: 'cloud', tailClientId: 't', status: 'synced' });
    state.setCursor('2026-12-07T10:00:00Z');
    expect(state.claim('a@example.com')).toBe(false); // the same account again changes nothing
    expect(state.get('chat-1')).toMatchObject({ remoteId: 'r1' });
    expect(state.claim('b@example.com')).toBe(true);
    expect(state.get('chat-1')).toEqual({ choice: 'device' });
    expect(state.cursor()).toBeNull();
    expect(state.claim(null)).toBe(false); // an unknown email never claims
  });
});
