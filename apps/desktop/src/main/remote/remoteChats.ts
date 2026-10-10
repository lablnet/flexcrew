/**
 * Which chats work in a folder on another machine. The machine is stored as a copy taken when the
 * chat was started, so removing it from the saved list never turns the chat into a local one, and
 * editing it later does not move the chat. A chat's own data (messages, permissions, snapshots)
 * stays on this computer in a folder of its own under `$FLEXCREW_HOME/remote/`.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { parseConnections, type RemoteConnection } from '@flexcrew/core/services/remote/connection.js';

export interface RemoteChat {
  connection: RemoteConnection;
  folder: string;
}

export class RemoteFolderError extends Error {}

/** A clean absolute folder on the machine, or an error in words for the user. */
export function normalizeRemoteFolder(raw: unknown): string {
  if (typeof raw !== 'string') throw new RemoteFolderError('Give the folder on the machine.');
  const folder = raw.trim();
  if (!folder.startsWith('/') || folder.length > 1024 || /[\u0000-\u001f]/.test(folder)) throw new RemoteFolderError('The folder must be a full path on the machine, starting with /.');
  const normalized = posix.normalize(folder).replace(/\/+$/, '') || '/';
  if (normalized === '/') throw new RemoteFolderError('Choose a project folder, not the root of the machine.');
  return normalized;
}

/** The local folder that holds a remote chat's own data. */
export function remoteDataFolder(home: string, chat: RemoteChat): string {
  const slug = chat.folder.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'root';
  return join(home, 'remote', chat.connection.id, slug);
}

export function createRemoteChats(file: string, home: string) {
  const read = (): Record<string, RemoteChat> => {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { connection?: unknown; folder?: unknown }>;
      const chats: Record<string, RemoteChat> = {};
      for (const [name, entry] of Object.entries(raw)) {
        const [connection] = parseConnections([entry?.connection]);
        if (!connection || typeof entry.folder !== 'string') continue;
        try { chats[name] = { connection, folder: normalizeRemoteFolder(entry.folder) }; } catch { /* dropped */ }
      }
      return chats;
    } catch {
      return {};
    }
  };
  const write = (chats: Record<string, RemoteChat>) => {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(chats, null, 2), { mode: 0o600 });
    renameSync(temp, file);
  };
  return {
    get: (sessionName: string): RemoteChat | undefined => read()[sessionName],
    /** Every remote chat, by name. */
    all: (): Record<string, RemoteChat> => read(),
    set(sessionName: string, chat: RemoteChat): void { write({ ...read(), [sessionName]: chat }); },
    delete(sessionName: string): void {
      const chats = read();
      if (!(sessionName in chats)) return;
      delete chats[sessionName];
      write(chats);
    },
    /** What `session.ts` needs at boot: the remote settings and the local data folder, or nothing for a local chat. */
    resolve(sessionName: string): { remote: { connection: RemoteConnection; folder: string }; projectRoot: string } | undefined {
      const chat = read()[sessionName];
      if (!chat) return undefined;
      const projectRoot = remoteDataFolder(home, chat);
      mkdirSync(projectRoot, { recursive: true });
      return { remote: { connection: chat.connection, folder: chat.folder }, projectRoot };
    },
  };
}
