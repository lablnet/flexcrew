/** Node adapter: runs a command on a saved machine with `ssh` or `wsl.exe` (argument arrays, no local shell). */
import { spawn } from 'node:child_process';
import { assertPrivateCapability } from '../privacy/runtime.js';
import { remoteLaunch, resolveSshOptions, sshChildEnvironment, type RemoteConnection, type SshOptionsSource } from './connection.js';

export interface RemoteExecResult {
  code: number;
  stdout: Buffer;
  stderr: string;
}

/** Runs one shell command line on the machine, optionally feeding it standard input. */
export type RemoteExec = (command: string, input?: Buffer) => Promise<RemoteExecResult>;

export const REMOTE_EXEC_LIMITS = { outputBytes: 25_000_000, defaultTimeoutMs: 60_000 } as const;

export interface RemoteExecOptions {
  cwd?: string;
  timeoutMs?: number;
  ssh?: SshOptionsSource;
  signal?: AbortSignal;
}

export function nodeRemoteExec(connection: RemoteConnection, options: RemoteExecOptions = {}): RemoteExec {
  assertPrivateCapability('Remote machine sessions');
  return (command, input) => new Promise<RemoteExecResult>((resolve, reject) => {
    try {
      assertPrivateCapability('Remote machine sessions');
    } catch (error) {
      reject(error);
      return;
    }
    const ssh = resolveSshOptions(options.ssh);
    const launch = remoteLaunch(connection, command, options.cwd, ssh);
    const child = spawn(launch.executable, launch.args, { shell: false, windowsHide: true, env: sshChildEnvironment(process.env, ssh), stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = '';
    let finished = false;
    const stop = () => { if (!child.killed) child.kill('SIGKILL'); };
    const timer = setTimeout(() => { stop(); settle(() => reject(new Error('The remote command timed out.'))); }, options.timeoutMs ?? REMOTE_EXEC_LIMITS.defaultTimeoutMs);
    options.signal?.addEventListener('abort', () => { stop(); settle(() => reject(new Error('The remote command was stopped.'))); }, { once: true });
    function settle(done: () => void) { if (finished) return; finished = true; clearTimeout(timer); done(); }
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > REMOTE_EXEC_LIMITS.outputBytes) { stop(); settle(() => reject(new Error('The remote command produced too much output.'))); return; }
      chunks.push(chunk);
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { if (stderr.length < 20_000) stderr += chunk; });
    child.once('error', error => settle(() => reject(error)));
    child.once('close', code => settle(() => resolve({ code: code ?? 1, stdout: Buffer.concat(chunks), stderr })));
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

/** Whether the machine answers: runs `true` with no password prompt allowed. */
export async function testConnection(connection: RemoteConnection, options: RemoteExecOptions = {}): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const result = await nodeRemoteExec(connection, { timeoutMs: 20_000, ...options })('echo flexcrew-ok');
    if (result.code === 0 && result.stdout.toString('utf8').includes('flexcrew-ok')) return { ok: true };
    const hint = /permission denied|publickey|password/i.test(result.stderr)
      ? ' FlexCrew cannot type a password. Add your key to the SSH agent (ssh-add) or choose a key file, or connect from the terminal and enter it there.'
      : '';
    return { ok: false, reason: `${result.stderr.trim().split('\n').slice(-2).join(' ').slice(0, 300) || `The machine answered with code ${result.code}.`}${hint}` };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'The connection failed.' };
  }
}
