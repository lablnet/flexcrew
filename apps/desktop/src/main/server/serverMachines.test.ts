import { describe, expect, it } from 'vitest';
import { normalizeConnection, type RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { createServerMachines, machineAddress } from './serverMachines.js';

const web = normalizeConnection({ kind: 'ssh', name: 'Web box', host: 'web.example.com', user: 'deploy', port: 2222 }, () => 'conn-0000000a');
const wsl = normalizeConnection({ kind: 'wsl', name: 'Local', host: 'Ubuntu' }, () => 'conn-0000000b');

function setup(home = async () => '/home/deploy') {
  let list: RemoteConnection[] = [web, wsl];
  let homeCalls = 0;
  const keyring: Array<[string, string]> = [];
  const machines = createServerMachines({
    connections: async () => list,
    home: async connection => { homeCalls += 1; return home(connection); },
    save: async input => { list = [...list, normalizeConnection(input, () => 'conn-0000000c')]; return list; },
    test: async id => (id === 'conn-0000000c' ? { ok: true } : { ok: false, reason: 'no' }),
    takeChatPassword: chat => (chat === 'code-7' ? 'Hunter2' : null),
    savePassword: async (id, password) => { keyring.push([id, password]); },
  });
  return { machines, keyring, homeCalls: () => homeCalls, move: () => { list = [{ ...web, host: 'new.example.com' }, wsl]; } };
}

describe('server machines', () => {
  it('lists names and where they are, never anything secret', async () => {
    expect(await setup().machines.list()).toEqual([
      { id: 'conn-0000000a', name: 'Web box', address: 'deploy@web.example.com:2222' },
      { id: 'conn-0000000b', name: 'Local', address: 'WSL Ubuntu' },
    ]);
    expect(machineAddress(wsl)).toBe('WSL Ubuntu');
  });

  it('finds a machine by name or id and reads its home once while its address stays the same', async () => {
    const { machines, homeCalls, move } = setup();
    expect(await machines.resolve('web box')).toMatchObject({ connection: web, folder: '/home/deploy' });
    await machines.resolve('conn-0000000a');
    expect(homeCalls()).toBe(1);
    move();
    await machines.resolve('Web box');
    expect(homeCalls()).toBe(2);
    await expect(machines.resolve('mail')).rejects.toThrow(/no saved machine called "mail"/);
  });

  it('saves a new machine and tests it by id', async () => {
    const { machines } = setup();
    const saved = await machines.save({ kind: 'ssh', name: 'Flexcrew web', host: 'Flexcrew.example.com', user: 'ubuntu' });
    expect(saved).toEqual({ id: 'conn-0000000c', name: 'Flexcrew web', address: 'ubuntu@Flexcrew.example.com' });
    expect(await machines.test(saved.id)).toEqual({ ok: true });
  });

  it('puts the password taken out of the chat into the keyring for a new SSH machine', async () => {
    const { machines, keyring } = setup();
    const saved = await machines.save({ kind: 'ssh', name: 'Flexcrew web', host: 'Flexcrew.example.com' }, { passwordFromChat: 'code-7' });
    expect(saved.savedPassword).toBe(true);
    expect(keyring).toEqual([['conn-0000000c', 'Hunter2']]);
    const none = setup();
    expect((await none.machines.save({ kind: 'ssh', name: 'Other', host: 'o.example.com' }, { passwordFromChat: 'code-8' })).savedPassword).toBeUndefined();
    expect(none.keyring).toEqual([]);
  });

  it('passes on why the home folder could not be read', async () => {
    const { machines } = setup(async () => { throw new Error('Web box could not be reached without a password prompt.'); });
    await expect(machines.resolve('Web box')).rejects.toThrow(/could not be reached/);
  });

  it('hides disabled machines from list() and refuses them in resolve()', async () => {
    const disabled = normalizeConnection({ kind: 'ssh', name: 'Staging', host: 'staging.example.com', enabled: false }, () => 'conn-0000000d');
    const list: RemoteConnection[] = [web, disabled];
    const machines = createServerMachines({
      connections: async () => list,
      home: async () => '/home/deploy',
      save: async () => list,
      test: async () => ({ ok: true }),
      takeChatPassword: () => null,
      savePassword: async () => undefined,
    });
    expect(await machines.list()).toEqual([
      { id: 'conn-0000000a', name: 'Web box', address: 'deploy@web.example.com:2222' },
    ]);
    await expect(machines.resolve('Staging')).rejects.toThrow(/no saved machine called "Staging"/);
    await expect(machines.resolve('conn-0000000d')).rejects.toThrow(/no saved machine called "conn-0000000d"/);
  });
});
