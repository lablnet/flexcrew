/**
 * The app's side of the local connection: a socket only this user can reach, one JSON line per
 * request and per answer, every request carrying the endpoint's token. It knows nothing of runs:
 * each checked request goes to a `RemotePilotPort`, which the desktop host supplies.
 */

import { timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { ensurePrivateDir, newEndpoint, removeEndpoint, writeEndpoint, type RemoteEndpoint } from './remoteEndpoint.js';
import { parseRemoteRequest, REMOTE_LIMITS, type RemoteRequest, type RemoteResponse, type RemoteStatus } from './remoteProtocol.js';

/** What the connection may ask of Flex Pilot; the host decides each one. */
export interface RemotePilotPort {
  run(task: string, mode: Extract<RemoteRequest, { op: 'run' }>['mode'], app: string | null): Promise<{ started: true; id: string } | { started: false; reason: string }>;
  status(id: string | null): RemoteStatus;
  /** How task `id` is going once it ended or `timeoutMs` passed, whichever is first. */
  wait(id: string, timeoutMs: number, signal: AbortSignal): Promise<RemoteStatus>;
  stop(): Promise<void>;
}

export class RemotePilotServer {
  private server: net.Server | null = null;
  private endpoint: RemoteEndpoint | null = null;
  private readonly open = new Set<net.Socket>();

  constructor(private readonly port: RemotePilotPort, private readonly home: string = getFlexCrewHome()) {}

  get listening(): boolean {
    return this.server !== null;
  }

  /** Listen with a fresh token. A stale socket file from an earlier run is removed first. */
  async start(): Promise<void> {
    if (this.server) return;
    const endpoint = newEndpoint(this.home);
    if (process.platform !== 'win32') {
      ensurePrivateDir(path.dirname(endpoint.path));
      removeStaleSocket(endpoint.path);
    }
    const server = net.createServer((socket) => this.accept(socket));
    server.maxConnections = REMOTE_LIMITS.connections;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(endpoint.path, () => {
        server.off('error', reject);
        resolve();
      });
    });
    if (process.platform !== 'win32') fs.chmodSync(endpoint.path, 0o600);
    this.server = server;
    this.endpoint = endpoint;
    writeEndpoint(endpoint, this.home);
  }

  /** Stop listening: open connections end, the endpoint file and socket go. */
  async stop(): Promise<void> {
    const server = this.server;
    const endpoint = this.endpoint;
    this.server = null;
    this.endpoint = null;
    if (!server) return;
    for (const socket of this.open) socket.destroy();
    this.open.clear();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    removeEndpoint(this.home);
    if (endpoint && process.platform !== 'win32') removeStaleSocket(endpoint.path);
  }

  private accept(socket: net.Socket): void {
    this.open.add(socket);
    const abort = new AbortController();
    socket.on('close', () => {
      this.open.delete(socket);
      abort.abort();
    });
    socket.on('error', () => socket.destroy());
    let buffer = '';
    let busy = false;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > REMOTE_LIMITS.lineBytes) return this.reply(socket, { ok: false, error: 'request too long' }, true);
      const end = buffer.indexOf('\n');
      if (end < 0 || busy) return;
      busy = true;
      const line = buffer.slice(0, end);
      buffer = '';
      void this.answer(line, abort.signal).then((response) => this.reply(socket, response, true));
    });
  }

  /** One request line to its answer. The token is checked before anything else is read. */
  private async answer(line: string, signal: AbortSignal): Promise<RemoteResponse> {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      return { ok: false, error: 'invalid request' };
    }
    if (!this.authorized((raw as { token?: unknown } | null)?.token)) return { ok: false, error: 'unauthorized' };
    const parsed = parseRemoteRequest(raw);
    if (!parsed.ok) return parsed;
    try {
      return { ok: true, value: await this.dispatch(parsed.request, signal) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  private async dispatch(request: RemoteRequest, signal: AbortSignal): Promise<unknown> {
    switch (request.op) {
      case 'run':
        return this.port.run(request.task, request.mode, request.app);
      case 'status':
        return this.port.status(request.id);
      case 'wait':
        return this.port.wait(request.id, request.timeoutMs, signal);
      case 'stop':
        await this.port.stop();
        return { stopped: true };
    }
  }

  private authorized(token: unknown): boolean {
    const expected = this.endpoint?.token;
    if (!expected || typeof token !== 'string' || token.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  }

  private reply(socket: net.Socket, response: RemoteResponse, close: boolean): void {
    if (socket.destroyed) return;
    socket.write(`${JSON.stringify(response)}\n`);
    if (close) socket.end();
  }
}

/** Remove a leftover socket file; anything else at that path is left alone (and listening then fails). */
function removeStaleSocket(where: string): void {
  try {
    if (fs.lstatSync(where).isSocket()) fs.rmSync(where, { force: true });
  } catch {
    // Nothing there.
  }
}
