import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeConnection } from '@flexcrew/core/services/remote/connection.js';
import { RemoteFolderError, createRemoteChats, normalizeRemoteFolder, remoteDataFolder } from './remoteChats.js';

const connection = normalizeConnection({ kind: 'ssh', name: 'Dev', host: 'dev.example.com' }, () => 'conn-0000000a');

describe('remote folders', () => {
  it('accepts a clean absolute path and tidies it', () => {
    expect(normalizeRemoteFolder(' /home/me/app/ ')).toBe('/home/me/app');
    expect(normalizeRemoteFolder('/home/me/./app//src/..')).toBe('/home/me/app');
  });
  it('refuses relative paths, control characters, the root and non-text', () => {
    for (const bad of ['app', '~/app', '/', '/..', '/a\nb', '/x'.repeat(600), 5, null]) expect(() => normalizeRemoteFolder(bad), String(bad)).toThrow(RemoteFolderError);
  });
});

describe('remote chats', () => {
  it('keeps a copy of the machine per chat and gives each a local data folder of its own', () => {
    const home = mkdtempSync(join(tmpdir(), 'remote-chats-'));
    const file = join(home, 'sub', 'remote-chats.json');
    const chats = createRemoteChats(file, home);
    expect(chats.resolve('code-1')).toBeUndefined();
    chats.set('code-1', { connection, folder: '/home/me/app' });
    const resolved = chats.resolve('code-1')!;
    expect(resolved.remote).toEqual({ connection, folder: '/home/me/app' });
    expect(resolved.projectRoot).toBe(remoteDataFolder(home, { connection, folder: '/home/me/app' }));
    expect(statSync(resolved.projectRoot).isDirectory()).toBe(true);
    // Unix file modes only; on Windows the file is private by living in the user's own profile.
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
    chats.set('code-2', { connection, folder: '/srv/other' });
    expect(chats.resolve('code-2')!.projectRoot).not.toBe(resolved.projectRoot);
    chats.delete('code-1');
    expect(chats.resolve('code-1')).toBeUndefined();
    expect(chats.resolve('code-2')).toBeDefined();
    expect(JSON.parse(readFileSync(file, 'utf8'))).not.toHaveProperty('code-1');
  });

  it('drops entries whose machine or folder no longer validates instead of treating the chat as local data', () => {
    const home = mkdtempSync(join(tmpdir(), 'remote-chats-'));
    const file = join(home, 'chats.json');
    const chats = createRemoteChats(file, home);
    chats.set('good', { connection, folder: '/srv/app' });
    writeFileSync(file, JSON.stringify({ bad: { connection: { id: 'conn-1', kind: 'ssh', name: 'x', host: '-oEvil' }, folder: '/x' }, worse: { connection, folder: 'relative' } }));
    expect(chats.resolve('bad')).toBeUndefined();
    expect(chats.resolve('worse')).toBeUndefined();
  });
});
