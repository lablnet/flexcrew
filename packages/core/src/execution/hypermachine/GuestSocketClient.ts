import * as net from 'node:net';
import type { VmExecOptions, VmExecResult } from '../../types/hypermachine.js';

/** Bounded newline-JSON RPC. Handles split packets, closed peers, and silent guests. */
export function sendGuestCommand(socketPath: string, options: VmExecOptions): Promise<VmExecResult> {
  const started = Date.now();
  return new Promise(resolve => {
    let done = false;
    let buffer = '';
    let stdout = '';
    let stderr = '';
    const client = net.createConnection({ path: socketPath });
    const finish = (exitCode: number, error = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      client.destroy();
      resolve({ exitCode, stdout, stderr: stderr + error, durationMs: Date.now() - started });
    };
    const abort = () => {
      if (client.writable) client.write('{"op":"cancel"}\n');
      finish(130, 'VM guest command cancelled.');
    };
    const timer = setTimeout(() => finish(124, 'VM guest command timed out.'), Math.max(1, (options.timeoutSec ?? 30) * 1000));
    const accept = (line: string) => {
      try {
        const response = JSON.parse(line);
        if (typeof response.stdout === 'string') stdout += response.stdout;
        if (typeof response.stderr === 'string') stderr += response.stderr;
        if (Number.isInteger(response.exitCode)) {
          if ((options.op === 'bootstrap' || options.op === 'health') && response.exitCode === 0) {
            if ((options.network !== undefined && response.network !== options.network) || response.protocolVersion !== 1 || response.ready !== true || !Array.isArray(response.mounts) || JSON.stringify(response.mounts) !== JSON.stringify(options.mounts ?? [])) {
              finish(1, 'Guest readiness or mount verification failed.');
              return;
            }
          }
          finish(response.exitCode);
        }
      } catch { finish(1, 'Invalid VM guest response.'); }
    };
    client.setEncoding('utf8');
    client.on('connect', () => {
      if (done) return;
      const { signal: _signal, ...request } = options;
      client.write(JSON.stringify({ ...request, cwd: options.cwd ?? '/tmp', env: options.env ?? {} }) + '\n');
    });
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener('abort', abort, { once: true });
    client.on('data', data => {
      buffer += data;
      if (Buffer.byteLength(buffer) + Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > 20 * 1024 * 1024) {
        finish(1, 'VM guest response exceeds 20 MB.');
        return;
      }
      let newline: number;
      while (!done && (newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim()) accept(line);
      }
    });
    client.on('error', error => finish(1, error.message));
    client.on('end', () => {
      if (buffer.trim() && !done) accept(buffer);
      if (!done) finish(1, 'VM guest closed the connection without an exit status.');
    });
    client.on('close', () => { if (!done) finish(1, 'VM guest transport closed unexpectedly.'); });
  });
}
