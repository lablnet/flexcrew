import { spawn, type ChildProcess } from 'node:child_process';
import * as net from 'node:net';
import { stopProcessTree } from '../../../utils/processTree.js';
import { remoteLaunch, resolveSshOptions, shellQuote, sshChildEnvironment, type RemoteConnection, type SshOptions, type SshOptionsSource } from '../../remote/connection.js';
import { nodeRemoteExec } from '../../remote/remoteExec.js';
import type { DevServerProcess, PreviewPorts, PreviewTarget } from '../ports.js';
import { nodePreviewPorts } from './nodePreviewHost.js';

const OUTPUT_TAIL_CHARS = 16_000;
/** How long a connection through the tunnel must stay open before the remote port counts as listening. */
const TUNNEL_PROBE_MS = 300;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

/** Shell line that exits 0 when something listens on the machine's loopback port. */
export function remoteListeningProbe(port: number): string {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid port.');
  return `if command -v nc >/dev/null 2>&1; then nc -z 127.0.0.1 ${port}; ` +
    `elif command -v bash >/dev/null 2>&1; then bash -c 'exec 3<>/dev/tcp/127.0.0.1/${port}' 2>/dev/null; else exit 1; fi`;
}

/**
 * Whether a connection to the local end of the tunnel reaches a listening server. ssh accepts the
 * connection at once and drops it when the machine's port is closed, so "connected and still open a
 * moment later" is the sign that the server is really there.
 */
function answersThroughTunnel(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let timer: NodeJS.Timeout | undefined;
    const done = (result: boolean) => { if (timer) clearTimeout(timer); socket.destroy(); resolve(result); };
    socket.once('connect', () => { timer = setTimeout(() => done(true), TUNNEL_PROBE_MS); });
    socket.once('close', () => done(false));
    socket.once('error', () => done(false));
  });
}

function spawnLaunch(launch: { executable: string; args: string[] }, ssh: SshOptions): ChildProcess {
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  return spawn(launch.executable, launch.args, { shell: false, detached: process.platform !== 'win32', windowsHide: true, env: sshChildEnvironment(process.env, ssh), stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * A dev server on another machine. The command runs there (over ssh with a terminal, so closing the
 * connection also ends it; or `wsl.exe`), and for ssh a second process forwards the machine's port to
 * the same port on this computer, so the page opens at localhost like a local one. WSL forwards
 * localhost by itself. The plan was approved as shown; nothing is added to it here except `env`.
 */
export function createRemotePreviewTarget(connection: RemoteConnection, source: SshOptionsSource = {}): PreviewTarget {
  const probe = async (port: number): Promise<boolean> => {
    try {
      return (await nodeRemoteExec(connection, { ssh: source, timeoutMs: 15_000 })(remoteListeningProbe(port))).code === 0;
    } catch {
      return false;
    }
  };
  const ports: PreviewPorts = {
    pickFreePort: () => nodePreviewPorts.pickFreePort(),
    isListening: port => (connection.kind === 'ssh' ? answersThroughTunnel(port) : nodePreviewPorts.isListening(port)),
    // Free on both sides: the local end is where the page opens, the machine's end is where the server binds.
    isFree: async port => !(await nodePreviewPorts.isListening(port)) && !(await probe(port)),
  };
  return {
    ports,
    launcher: {
      // The machine has its own environment; only the plan's variables are sent.
      baseEnvironment: () => ({}),
      async start({ command, cwd, env }): Promise<DevServerProcess> {
        const ssh: SshOptions = resolveSshOptions(source);
        for (const key of Object.keys(env)) if (!ENV_NAME.test(key)) throw new Error(`"${key}" is not a valid environment variable name.`);
        const assignments = Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string').map(([key, value]) => `${key}=${shellQuote(value)}`);
        const port = Number(env.PORT);
        const server = spawnLaunch(remoteLaunch(connection, `exec env ${assignments.join(' ')} ${command}`, cwd, { ...ssh, tty: connection.kind === 'ssh' }), ssh);
        const tunnel = connection.kind === 'ssh' && Number.isInteger(port)
          ? spawnLaunch(remoteLaunch(connection, 'true', undefined, { ...ssh, forward: { local: port, remote: port } }), ssh)
          : null;
        let tail = '';
        const collect = (prefix: string) => (chunk: Buffer) => { tail = (tail + (prefix ? chunk.toString('utf8').split('\n').map(line => (line ? `${prefix}${line}` : line)).join('\n') : chunk.toString('utf8'))).slice(-OUTPUT_TAIL_CHARS); };
        server.stdout?.on('data', collect(''));
        server.stderr?.on('data', collect(''));
        tunnel?.stderr?.on('data', collect('[tunnel] '));
        let serverExited = false;
        let tunnelExited = false;
        // The manager drops a server as soon as either process has ended, so it never gets to kill the other one:
        // each end stops its partner itself, or a surviving ssh would stay behind for good.
        server.once('exit', () => { serverExited = true; if (tunnel && !tunnelExited) stopProcessTree(tunnel); });
        tunnel?.once('exit', () => { tunnelExited = true; tail += '\n[tunnel] The port forward ended.'; if (!serverExited) stopProcessTree(server); });
        const failed = (error: Error) => { tail += `\n${error.message}`; };
        server.once('error', error => { serverExited = true; failed(error); });
        tunnel?.once('error', error => { tunnelExited = true; failed(error); if (!serverExited) stopProcessTree(server); });
        try {
          await new Promise<void>((resolve, reject) => { server.once('spawn', resolve); server.once('error', reject); });
        } catch (error) {
          // The server never started: the tunnel that was already opened for it must not stay.
          if (tunnel) stopProcessTree(tunnel);
          throw error;
        }
        // Neither may keep a CLI process alive; the manager kills them on shutdown.
        for (const child of [server, tunnel]) {
          child?.unref();
          (child?.stdout as { unref?: () => void } | null | undefined)?.unref?.();
          (child?.stderr as { unref?: () => void } | null | undefined)?.unref?.();
        }
        return {
          pid: server.pid,
          hasExited: () => serverExited || tunnelExited,
          kill: () => { stopProcessTree(server); if (tunnel) stopProcessTree(tunnel); },
          output: () => tail,
        };
      },
    },
  };
}
