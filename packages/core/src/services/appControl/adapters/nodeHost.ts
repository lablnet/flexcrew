import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Clock, DebugPorts, ProfileStore } from '../ports.js';

const PROBE_TIMEOUT_MS = 1_000;
const PROFILE_PREFIX = 'flexcrew-app-control-';

/** Ask the OS for a free loopback port. The app binds it a moment later; `launch` re-checks it first. */
function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => (port ? resolve(port) : reject(new Error('Could not pick a free port.'))));
    });
  });
}

/** True when a Chromium DevTools endpoint answers on the loopback port. Never follows redirects. */
async function probeDebugEndpoint(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { webSocketDebuggerUrl?: unknown };
    return typeof body.webSocketDebuggerUrl === 'string';
  } catch {
    return false;
  }
}

/** Remove a throwaway profile. Only directories this adapter created (by name, under the temp dir) are touched. */
function removeDir(dir: string): void {
  const resolved = path.resolve(dir);
  if (!path.basename(resolved).startsWith(PROFILE_PREFIX)) return;
  try {
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    // Best effort: a still-exiting app can hold files for a moment; the OS clears the temp dir later.
  }
}

export const nodeDebugPorts: DebugPorts = { pickFreePort, probeDebugEndpoint };

export const nodeProfileStore: ProfileStore = {
  create: () => fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), PROFILE_PREFIX)),
  remove: removeDir,
};

export const systemClock: Clock = {
  now: Date.now,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
