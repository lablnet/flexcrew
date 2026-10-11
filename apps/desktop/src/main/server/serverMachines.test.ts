import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeConnection } from '@flexcrew/core/services/remote/connection.js';
import { createServerMachines } from './serverMachines.js';

const web = normalizeConnection({ kind: 'ssh', name: 'Web box', host: 'web.example.com', user: 'deploy' }, () => 'conn-0000000a');
const db = normalizeConnection({ kind: 'ssh', name: 'DB box', host: 'db.example.com' }, () => 'conn-0000000b');

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'server-machines-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const machines = (home = async () => '/home/deploy') => createServerMachines({
  connections: async () => [web, db],
  home,
  dataFolder: (connection, folder) => path.join(dir, connection.id, folder.replace(/\//g, '_')),
});

describe('server machines', () => {
  it('lists names and ids only', async () => {
    expect(await machines().list()).toEqual([{ id: 'conn-0000000a', name: 'Web box' }, { id: 'conn-0000000b', name: 'DB box' }]);
  });

  it('resolves by name or id to the home folder and a data folder that exists', async () => {
    const target = await machines().resolve('web box');
    expect(target).toMatchObject({ connection: web, folder: '/home/deploy' });
    expect(fs.existsSync(target.projectRoot)).toBe(true);
    expect((await machines().resolve('conn-0000000b')).connection).toBe(db);
  });

  it('starts a chat only on a saved machine by id, and passes on why the home folder could not be read', async () => {
    await expect(machines().byId('Web box')).rejects.toThrow(/no longer saved/);
    await expect(machines().byId(5)).rejects.toThrow(/no longer saved/);
    await expect(machines().resolve('mail')).rejects.toThrow(/no saved machine called "mail"/);
    await expect(machines(async () => { throw new Error('Web box could not be reached without a password prompt.'); }).byId('conn-0000000a')).rejects.toThrow(/could not be reached/);
  });
});
