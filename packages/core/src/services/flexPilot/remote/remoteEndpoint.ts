/**
 * Where the local connection lives and how a program proves it may use it. The app listens on a
 * Unix socket in a private folder of the FlexCrew home (a named pipe on Windows) and writes the
 * socket's path and a fresh random token to a file only this user can read. A program must send
 * that token with every request, so being able to reach the socket alone is not enough.
 */

import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../workspace/jsonFileStore.js';

export interface RemoteEndpoint {
  /** The socket (or pipe) to connect to. */
  path: string;
  /** Sent with every request; changes every time the app starts listening. */
  token: string;
}

const TOKEN_BYTES = 32;

export function endpointFile(home: string = getFlexCrewHome()): string {
  return path.join(home, 'flex-pilot-endpoint.json');
}

/** The socket's path: a private folder on macOS and Linux, a named pipe unique to this home on Windows. */
export function socketPath(home: string = getFlexCrewHome(), platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return `\\\\.\\pipe\\flexcrew-flex-pilot-${createHash('sha256').update(path.resolve(home)).digest('hex').slice(0, 16)}`;
  return path.join(home, 'run', 'flex-pilot.sock');
}

/** A private folder for the socket: made 0700, refused when another user owns it or others can write to it. */
export function ensurePrivateDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`${dir} is not a folder`);
  if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) throw new Error(`${dir} belongs to another user`);
  if (stat.mode & 0o077) fs.chmodSync(dir, 0o700);
}

/** A new endpoint for this home, with a fresh token. */
export function newEndpoint(home: string = getFlexCrewHome()): RemoteEndpoint {
  return { path: socketPath(home), token: randomBytes(TOKEN_BYTES).toString('hex') };
}

export function writeEndpoint(endpoint: RemoteEndpoint, home: string = getFlexCrewHome()): void {
  writeJsonFile(endpointFile(home), endpoint, { mode: 0o600 });
}

/** The endpoint the app wrote, or null when there is none (the app is not listening) or it is malformed. */
export function readEndpoint(home: string = getFlexCrewHome()): RemoteEndpoint | null {
  const raw = readJsonFile<unknown>(endpointFile(home), null);
  if (typeof raw !== 'object' || raw === null) return null;
  const { path: where, token } = raw as Record<string, unknown>;
  if (typeof where !== 'string' || !where || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
  return { path: where, token };
}

export function removeEndpoint(home: string = getFlexCrewHome()): void {
  fs.rmSync(endpointFile(home), { force: true });
}
