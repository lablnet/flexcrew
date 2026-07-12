import { spawn } from 'node:child_process';
import * as net from 'node:net';
import { protectedCommand } from '../../../execution/protectedCommand.js';
import { stopProcessTree } from '../../../utils/processTree.js';
import { terminalEnvironment } from '../../terminal/terminalEnvironment.js';
import type { DevServerLauncher, DevServerProcess, PreviewClock, PreviewPorts } from '../ports.js';

const OUTPUT_TAIL_CHARS = 16_000;
const CONNECT_TIMEOUT_MS = 500;

/**
 * Starts an approved dev-server command inside the same OS boundary as the agent's other shell
 * commands, as the leader of its own process group so the whole tree stops together.
 */
export const nodeDevServerLauncher: DevServerLauncher = {
  // The same allowlist as the user's terminal: PATH and locale, no provider keys or tokens.
  baseEnvironment: () => terminalEnvironment(),
  async start({ command, cwd, env }): Promise<DevServerProcess> {
    const launch = protectedCommand(command, { cwd });
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(launch.executable, launch.args, {
      cwd, env, shell: false, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let tail = '';
    const collect = (chunk: Buffer) => { tail = (tail + chunk.toString('utf8')).slice(-OUTPUT_TAIL_CHARS); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    let exited = false;
    child.once('exit', () => { exited = true; });
    child.once('error', error => { exited = true; tail += `\n${error.message}`; });
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    // A dev server must not keep a CLI process alive; the manager kills it on shutdown.
    child.unref();
    (child.stdout as { unref?: () => void }).unref?.();
    (child.stderr as { unref?: () => void }).unref?.();
    return { pid: child.pid, hasExited: () => exited, kill: () => stopProcessTree(child), output: () => tail };
  },
};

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

function connects(host: string, port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.connect({ host, port });
    const done = (result: boolean) => { socket.destroy(); resolve(result); };
    socket.setTimeout(CONNECT_TIMEOUT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

export const nodePreviewPorts: PreviewPorts = {
  pickFreePort,
  // Dev servers bind IPv4, IPv6 or both; either counts.
  isListening: async port => (await connects('127.0.0.1', port)) || (await connects('::1', port)),
};

export const systemPreviewClock: PreviewClock = {
  now: () => Date.now(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
};
