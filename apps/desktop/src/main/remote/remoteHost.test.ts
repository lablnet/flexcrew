import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRemoteHost } from './remoteHost.js';
import { createRemotePasswords, type PasswordVault } from './remotePasswords.js';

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
    // Unix file modes only; on Windows the file is private by living in the user's own profile.
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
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

describe('remote host: saved passwords', () => {
  function withPasswords() {
    const stored = new Map<string, string>();
    let n = 0;
    const vault: PasswordVault = { available: () => true, put: secret => { const id = `c${n++}`; stored.set(id, secret); return id; }, get: id => (id ? stored.get(id) : undefined), remove: id => { if (id) stored.delete(id); } };
    const dir = mkdtempSync(join(tmpdir(), 'remote-host-pw-'));
    const passwords = createRemotePasswords({ file: join(dir, 'passwords.json'), vault });
    const remote = createRemoteHost({ file: join(dir, 'connections.json'), test: async () => ({ ok: true as const }), checkFolder: async () => true, passwords });
    return { remote, passwords, stored };
  }

  it('saves a password for an SSH machine only, and reports which machines have one', async () => {
    const { remote, passwords } = withPasswords();
    const [ssh] = await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com', user: 'me' });
    const list = await remote.save({ kind: 'wsl', name: 'U', host: 'Ubuntu' });
    const wsl = list.find(item => item.kind === 'wsl')!;
    expect(await remote.setPassword(ssh!.id, 'secret')).toEqual({ available: true, saved: [ssh!.id] });
    expect(passwords.get(ssh!.id)).toBe('secret');
    await expect(remote.setPassword(wsl.id, 'x')).rejects.toThrow(/Only SSH/);
    await expect(remote.setPassword('conn-deadbeef', 'x')).rejects.toThrow(/no longer saved/);
    await expect(remote.setPassword(ssh!.id, 'a\nb')).rejects.toThrow(/line break/);
    expect((await remote.forgetPassword(ssh!.id)).saved).toEqual([]);
  });

  it('forgets the password when the machine is removed or its address changes, not when only the name does', async () => {
    const { remote, passwords, stored } = withPasswords();
    const [first] = await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com', user: 'me' });
    await remote.setPassword(first!.id, 'secret');
    await remote.save({ ...first, name: 'Renamed' });
    expect(passwords.get(first!.id)).toBe('secret');
    await remote.save({ ...first, host: 'evil.example.com' });
    expect(passwords.get(first!.id)).toBeNull();
    expect(stored.size).toBe(0);
    await remote.setPassword(first!.id, 'again');
    await remote.save({ ...first, host: 'evil.example.com', user: 'root' });
    expect(passwords.get(first!.id)).toBeNull();
    await remote.setPassword(first!.id, 'third');
    await remote.remove(first!.id);
    expect(passwords.get(first!.id)).toBeNull();
    expect(stored.size).toBe(0);
  });

  it('says passwords are unavailable without a store', async () => {
    const { host: remote } = host();
    expect(remote.passwordState()).toEqual({ available: false, saved: [] });
    const [saved] = await remote.save({ kind: 'ssh', name: 'A', host: 'a.example.com' });
    await expect(remote.setPassword(saved!.id, 'x')).rejects.toThrow(/not available/);
  });
});
