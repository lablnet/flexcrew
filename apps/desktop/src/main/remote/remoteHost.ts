/**
 * Desktop side of saved remote machines: the list on disk, "Test connection" (one command, no
 * password prompt allowed) and the line a user's terminal runs to open a shell there. Rules and
 * argument building are core's (`services/remote/`); nothing here runs a command by itself except
 * the test, which the user asks for with a click.
 */
import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import {
  REMOTE_LIMITS, RemoteConnectionError, interactiveShellLine, normalizeConnection, parseConnections, type RemoteConnection,
} from '@flexcrew/core/services/remote/connection.js';
import { nodeRemoteExec, testConnection } from '@flexcrew/core/services/remote/remoteExec.js';
import { shellQuote } from '@flexcrew/core/services/remote/connection.js';
import { RemoteFolderError, normalizeRemoteFolder } from './remoteChats.js';
import { createRemotePasswords, type RemotePasswords } from './remotePasswords.js';
import { sshOptionsFor } from '@flexcrew/core/services/remote/askpass.js';
import { desktopSettings } from '../settings/settingsService.js';

export interface RemoteHostDeps {
  file: string;
  /** Runs the connection test; replaced in tests. */
  test: (connection: RemoteConnection) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Whether `folder` is a directory on the machine; a string is the reason it is not (or could not be checked). */
  checkFolder: (connection: RemoteConnection, folder: string) => Promise<true | string>;
  /** Saved passwords; a machine's password is forgotten when the machine goes or its address changes. */
  passwords?: RemotePasswords;
}

/** The parts of a machine a saved password is for: the same secret must never go to a different address. */
const addressOf = (connection: RemoteConnection) => JSON.stringify([connection.kind, connection.host, connection.user ?? null, connection.port ?? null, connection.jumpHost ?? null]);

export function createRemoteHost(deps: RemoteHostDeps) {
  async function read(): Promise<RemoteConnection[]> {
    try {
      return parseConnections(JSON.parse(await fs.readFile(deps.file, 'utf8')));
    } catch {
      return [];
    }
  }
  async function write(list: RemoteConnection[]): Promise<void> {
    await fs.mkdir(dirname(deps.file), { recursive: true });
    const temp = `${deps.file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(list, null, 2), { mode: 0o600 });
    await fs.rename(temp, deps.file);
  }
  async function find(id: unknown): Promise<RemoteConnection> {
    const found = typeof id === 'string' ? (await read()).find(connection => connection.id === id) : undefined;
    if (!found) throw new RemoteConnectionError('That machine is no longer saved.');
    return found;
  }

  return {
    list: read,

    /** Add a machine, or replace the one with the same id. */
    async save(input: unknown): Promise<RemoteConnection[]> {
      const connection = normalizeConnection(input, () => `conn-${randomBytes(4).toString('hex')}`);
      const list = await read();
      const index = list.findIndex(item => item.id === connection.id);
      if (index < 0 && list.length >= REMOTE_LIMITS.connections) throw new RemoteConnectionError(`You can save up to ${REMOTE_LIMITS.connections} machines.`);
      // A password was saved for that address; pointing the machine elsewhere must not send it there.
      if (index >= 0 && addressOf(list[index]!) !== addressOf(connection)) deps.passwords?.forget(connection.id);
      if (index >= 0) list[index] = connection; else list.push(connection);
      await write(list);
      return list;
    },

    async remove(id: unknown): Promise<RemoteConnection[]> {
      const list = (await read()).filter(connection => connection.id !== id);
      await write(list);
      if (typeof id === 'string') deps.passwords?.forget(id);
      return list;
    },

    /** Which machines have a saved password, and whether one can be saved here at all. */
    passwordState(): { available: boolean; saved: string[] } {
      return { available: deps.passwords?.available() ?? false, saved: deps.passwords?.ids() ?? [] };
    },

    /** Save the password the user typed for an SSH machine. */
    async setPassword(id: unknown, password: unknown): Promise<{ available: boolean; saved: string[] }> {
      const connection = await find(id);
      if (connection.kind !== 'ssh') throw new RemoteConnectionError('Only SSH machines use a password.');
      if (!deps.passwords) throw new RemoteConnectionError('Saved passwords are not available.');
      deps.passwords.set(connection.id, password);
      return this.passwordState();
    },

    async forgetPassword(id: unknown): Promise<{ available: boolean; saved: string[] }> {
      const connection = await find(id);
      deps.passwords?.forget(connection.id);
      return this.passwordState();
    },

    async test(id: unknown) {
      return deps.test(await find(id));
    },

    /** Check a folder on a saved machine before a chat starts there. Returns the machine and the clean folder. */
    async prepareChat(id: unknown, folder: unknown): Promise<{ connection: RemoteConnection; folder: string }> {
      const connection = await find(id);
      const clean = normalizeRemoteFolder(folder);
      const answer = await deps.checkFolder(connection, clean);
      if (answer !== true) throw new RemoteFolderError(answer);
      return { connection, folder: clean };
    },

    /** The line to type into the user's terminal; the renderer runs it from the user's click. */
    async shellLine(id: unknown): Promise<string> {
      return interactiveShellLine(await find(id));
    },
  };
}

async function checkRemoteFolder(connection: RemoteConnection, folder: string): Promise<true | string> {
  try {
    const result = await nodeRemoteExec(connection, { timeoutMs: 20_000, ssh: () => sshOptionsFor(connection) })(`[ -d ${shellQuote(folder)} ]`);
    if (result.code === 0) return true;
    if (result.code === 1) return `${folder} is not a folder on ${connection.name}.`;
    return `${connection.name} could not be reached without a password prompt: ${result.stderr.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? 'unknown error'}`;
  } catch (error) {
    return error instanceof Error ? error.message : 'The machine could not be reached.';
  }
}

export const remotePasswords = createRemotePasswords({ file: join(getFlexCrewHome(), 'remote-passwords.json'), vault: desktopSettings.credentialVault() });
export const remoteHost = createRemoteHost({
  file: join(getFlexCrewHome(), 'remote-connections.json'),
  passwords: remotePasswords,
  // A saved password is used here too, so "Test" says whether it works.
  test: connection => testConnection(connection, { ssh: () => sshOptionsFor(connection) }),
  checkFolder: checkRemoteFolder,
});
