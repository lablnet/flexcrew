import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRemoteHost } from './remoteHost.js';

function host(test = async () => ({ ok: true as const }), checkFolder: (c: unknown, f: string) => Promise<true | string> = async () => true) {
  const file = join(mkdtempSync(join(tmpdir(), 'remote-host-')), 'sub', 'connections.json');
  return { file, host: createRemoteHost({ file, test, checkFolder }) };
}

describe('remote host', () => {
  it('saves, replaces and removes machines, keeping the file private', async () => {
    const { file, host: remote } = host();
    expect(await remote.list()).toEqual([]);
    const [first] = await remote.save({ kind: 'ssh', name: 'Dev', host: 'dev.example.com', user: 'umer' });
    expect(first!.id).toMatch(/^conn-[0-9a-f]{8}$/);
    expect(statSync(file).mode & 0o077).toBe(0);
    const renamed = await remote.save({ ...first, name: 'Dev box' });
    expect(renamed).toHaveLength(1);
    expect(renamed[0]!.name).toBe('Dev box');
    await remote.save({ kind: 'wsl', name: 'Ubuntu', host: 'Ubuntu' });
    expect((await remote.list()).map(item => item.kind)).toEqual(['ssh', 'wsl']);
    expect((await remote.remove(first!.id)).map(item => item.kind)).toEqual(['wsl']);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(1);
  });

  it('refuses invalid machines and unknown ids, and never stores a password field', async () => {
    const { file, host: remote } = host();
    await expect(remote.save({ kind: 'ssh', name: 'x', host: '-oProxyCommand=evil' })).rejects.toThrow(/valid/);
    await expect(remote.shellLine('conn-deadbeef')).rejects.toThrow(/no longer saved/);
    await expect(remote.test(5)).rejects.toThrow(/no longer saved/);
    await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com', password: 'hunter2' });
    expect(readFileSync(file, 'utf8')).not.toContain('hunter2');
  });

  it('tests only a saved machine and returns the line for its terminal', async () => {
    const asked: string[] = [];
    const { host: remote } = host(async () => ({ ok: true as const }));
    const [saved] = await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com', user: 'me' });
    expect(await remote.test(saved!.id)).toEqual({ ok: true });
    expect(await remote.shellLine(saved!.id)).toMatch(/^ssh .* -- me@a\.example\.com$/);
    expect(asked).toEqual([]);
  });

  it('prepares a chat only for a saved machine and an existing absolute folder', async () => {
    const { host: remote } = host(undefined, async (_c, folder) => (folder === '/srv/app' ? true : `${folder} is not a folder.`));
    const [saved] = await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com' });
    expect(await remote.prepareChat(saved!.id, ' /srv/app/ ')).toMatchObject({ folder: '/srv/app', connection: { id: saved!.id } });
    await expect(remote.prepareChat(saved!.id, '/missing')).rejects.toThrow(/not a folder/);
    await expect(remote.prepareChat(saved!.id, 'relative')).rejects.toThrow(/full path/);
    await expect(remote.prepareChat('conn-deadbeef', '/srv/app')).rejects.toThrow(/no longer saved/);
  });
});
