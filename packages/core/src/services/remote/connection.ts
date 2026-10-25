/**
 * Saved remote machines (SSH hosts and WSL distributions) and the exact argument lists used to
 * reach them. Everything here is pure: a connection is validated field by field, and a command is
 * always an argument array for `spawn` (never one string for a local shell), so a host name or
 * path can never become part of a command line.
 *
 * Passwords and key passphrases are NOT stored in a connection. Keys and the agent come from the
 * user's own `~/.ssh` setup; a password is typed into the terminal that runs `ssh`.
 */
import * as path from 'node:path';
import { localQuoteShell, quoteFor, shellQuote as posixQuote } from '../../utils/shellQuote.js';

export type RemoteKind = 'ssh' | 'wsl';

export interface RemoteConnection {
  /** Stable id (`conn-` + 8 hex digits). */
  id: string;
  kind: RemoteKind;
  /** Name shown to the user. */
  name: string;
  /** ssh: host name, address or an alias from `~/.ssh/config`. wsl: the distribution name. */
  host: string;
  user?: string;
  port?: number;
  /** ssh: private key file (absolute). Empty uses the agent and `~/.ssh/config`. */
  identityFile?: string;
  /** ssh: jump host (`ProxyJump`), as `[user@]host[:port]`. */
  jumpHost?: string;
  /** When false, the machine is hidden from agents (defaults to true). */
  enabled?: boolean;
}

/** Whether a saved machine is enabled for agents (defaults to true when omitted). */
export function isConnectionEnabled(connection: Pick<RemoteConnection, 'enabled'>): boolean {
  return connection.enabled !== false;
}

export class RemoteConnectionError extends Error {}

export const REMOTE_LIMITS = { connections: 50, nameChars: 60 } as const;

const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,251}[A-Za-z0-9])?$/;
const IPV6 = /^[0-9A-Fa-f:]{2,45}$/;
const USER = /^[A-Za-z_][A-Za-z0-9._-]{0,63}$/;
const DISTRO = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/;
const JUMP = /^(?:[A-Za-z_][A-Za-z0-9._-]{0,63}@)?[A-Za-z0-9][A-Za-z0-9._-]{0,251}(?::\d{1,5})?$/;
const ID = /^conn-[0-9a-f]{8}$/;

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new RemoteConnectionError(`${what} is missing.`);
  return value.trim();
}

/** Check one connection from untrusted input and return the clean copy. Throws `RemoteConnectionError` in words for the user. */
export function normalizeConnection(raw: unknown, newId: () => string = () => `conn-${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`): RemoteConnection {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RemoteConnectionError('Invalid connection.');
  const row = raw as Record<string, unknown>;
  const kind = row.kind === 'wsl' ? 'wsl' : row.kind === 'ssh' ? 'ssh' : null;
  if (!kind) throw new RemoteConnectionError('Choose SSH or WSL.');
  const name = text(row.name, 'The name');
  if (!name || name.length > REMOTE_LIMITS.nameChars || /[\u0000-\u001f]/.test(name)) throw new RemoteConnectionError(`Give the connection a name of up to ${REMOTE_LIMITS.nameChars} characters.`);
  const host = text(row.host, kind === 'ssh' ? 'The host' : 'The distribution');
  const id = typeof row.id === 'string' && ID.test(row.id) ? row.id : newId();
  if (!ID.test(id)) throw new RemoteConnectionError('Invalid connection id.');

  const disabled = row.enabled === false;

  if (kind === 'wsl') {
    if (!DISTRO.test(host)) throw new RemoteConnectionError('The distribution name is not valid.');
    return disabled ? { id, kind, name, host, enabled: false } : { id, kind, name, host };
  }
  // A leading "-" would make ssh read the host as an option; the pattern forbids it, and `--` is used as well.
  if (!(HOST.test(host) || IPV6.test(host))) throw new RemoteConnectionError('The host is not a valid name or address.');
  const connection: RemoteConnection = disabled ? { id, kind, name, host, enabled: false } : { id, kind, name, host };
  if (row.user !== undefined && row.user !== '') {
    const user = text(row.user, 'The user');
    if (!USER.test(user)) throw new RemoteConnectionError('The user name is not valid.');
    connection.user = user;
  }
  if (row.port !== undefined && row.port !== '' && row.port !== null) {
    const port = typeof row.port === 'string' ? Number(row.port) : row.port;
    if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) throw new RemoteConnectionError('The port must be a number from 1 to 65535.');
    connection.port = port;
  }
  if (row.identityFile !== undefined && row.identityFile !== '') {
    const file = text(row.identityFile, 'The key file');
    if (!path.isAbsolute(file) || file.length > 1024 || /[\u0000-\u001f]/.test(file) || file.startsWith('-')) throw new RemoteConnectionError('The key file must be a full path.');
    connection.identityFile = file;
  }
  if (row.jumpHost !== undefined && row.jumpHost !== '') {
    const jump = text(row.jumpHost, 'The jump host');
    if (!JUMP.test(jump)) throw new RemoteConnectionError('The jump host must look like [user@]host[:port].');
    connection.jumpHost = jump;
  }
  return connection;
}

/** `user@host` for ssh, the distribution name for WSL. */
export function connectionTarget(connection: RemoteConnection): string {
  return connection.user ? `${connection.user}@${connection.host}` : connection.host;
}

export interface SshOptions {
  /** Directory for the control socket (private to the user); reuses one connection for many commands. */
  controlDir?: string;
  /** Allocate a terminal (`-tt`), for an interactive shell. */
  tty?: boolean;
  /** Never ask for a password or passphrase (commands run by FlexCrew must not hang on a prompt). */
  batch?: boolean;
  connectTimeoutSeconds?: number;
  /** Forward `127.0.0.1:<local>` to `127.0.0.1:<remote>` on the machine (for a dev server). */
  forward?: { local: number; remote: number };
  /**
   * A password the user saved for this machine. ssh asks for it through `SSH_ASKPASS` (the helper
   * script prints it for a password prompt only), once: a wrong password fails instead of retrying.
   */
  askpass?: { script: string; secret: string };
}

/** Options, or a function that gives them when ssh is about to run (so a password saved later is used by chats that are already open). */
export type SshOptionsSource = SshOptions | (() => SshOptions);

/**
 * Where a connection goes: kind, host, user, port and jump host. A saved password belongs to one such
 * address; a copy of the machine kept by an older chat (same id, old host) must not get the password of
 * the machine as it is now.
 */
export function connectionAddressKey(connection: RemoteConnection): string {
  return JSON.stringify([connection.kind, connection.host, connection.user ?? null, connection.port ?? null, connection.jumpHost ?? null]);
}

export function resolveSshOptions(source: SshOptionsSource | undefined): SshOptions {
  return typeof source === 'function' ? source() : source ?? {};
}

/** The variables ssh needs to find the user's agent and config, plus the askpass ones when a saved password is used. Never the whole environment. */
export function sshChildEnvironment(source: NodeJS.ProcessEnv = process.env, options: SshOptions = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ['PATH', 'HOME', 'USER', 'LOGNAME', 'SSH_AUTH_SOCK', 'SystemRoot', 'USERPROFILE', 'TMPDIR', 'LANG']) if (source[key] !== undefined) env[key] = source[key];
  if (options.askpass) {
    env.SSH_ASKPASS = options.askpass.script;
    // ssh uses the helper even with a terminal around, and without a display (OpenSSH 8.4 or newer).
    env.SSH_ASKPASS_REQUIRE = 'force';
    env.DISPLAY = source.DISPLAY || ':0';
    env.FLEXCREW_ASKPASS_VALUE = options.askpass.secret;
  }
  return env;
}

function sshBaseArgs(connection: RemoteConnection, options: SshOptions): string[] {
  const args: string[] = [];
  if (options.tty) args.push('-tt');
  // A saved password needs ssh to be allowed to ask; the helper answers password prompts only, once.
  // A host key is never accepted for the user (the Windows helper cannot read the prompt to refuse it, so ssh must not ask).
  // The server cannot send its own prompt text to the helper: keyboard-interactive is off, so only the password and passphrase questions remain.
  if (options.askpass) args.push('-o', 'BatchMode=no', '-o', 'NumberOfPasswordPrompts=1', '-o', 'KbdInteractiveAuthentication=no', '-o', 'StrictHostKeyChecking=yes');
  else if (options.batch) args.push('-o', 'BatchMode=yes');
  args.push('-o', `ConnectTimeout=${options.connectTimeoutSeconds ?? 15}`, '-o', 'ServerAliveInterval=30');
  if (options.controlDir) args.push('-o', 'ControlMaster=auto', '-o', 'ControlPersist=120', '-o', `ControlPath=${path.join(options.controlDir, '%C')}`);
  if (connection.port) args.push('-p', String(connection.port));
  if (connection.identityFile) args.push('-i', connection.identityFile, '-o', 'IdentitiesOnly=yes');
  if (connection.jumpHost) args.push('-J', connection.jumpHost);
  if (options.forward) args.push('-L', `127.0.0.1:${options.forward.local}:127.0.0.1:${options.forward.remote}`, '-N');
  return args;
}

/** Quote a value for the remote POSIX shell: single quotes, with embedded quotes closed and escaped. */
export function shellQuote(value: string): string {
  try {
    return posixQuote(value);
  } catch {
    throw new RemoteConnectionError('A value contains a null character.');
  }
}

/** Arguments for `ssh` that run `command` on the machine in `cwd`. The host comes after `--`. */
export function sshCommandArgs(connection: RemoteConnection, command: string, cwd: string | undefined, options: SshOptions = {}): string[] {
  const remote = cwd ? `cd ${shellQuote(cwd)} && ${command}` : command;
  return [...sshBaseArgs(connection, { batch: true, ...options }), '--', connectionTarget(connection), remote];
}

/** The `ssh` line a user's terminal runs to get an interactive shell (typed into the pty, so passwords and passphrases are asked there). */
export function sshInteractiveLine(connection: RemoteConnection): string {
  if (connection.kind !== 'ssh') throw new RemoteConnectionError('This is not an SSH connection.');
  const args = [...sshBaseArgs(connection, { batch: false }), '--', connectionTarget(connection)];
  // Typed into the terminal on THIS computer: PowerShell or cmd.exe on Windows, where single quotes mean nothing.
  const local = localQuoteShell();
  try {
    return ['ssh', ...args.map(arg => (/^[A-Za-z0-9@_./:=+,-]+$/.test(arg) ? arg : quoteFor(local, arg)))].join(' ');
  } catch {
    throw new RemoteConnectionError('A value of this machine cannot be passed safely to the Windows command line. Use a simpler key file path or jump host.');
  }
}

/** Arguments for `wsl.exe` that run `command` in the distribution. */
export function wslCommandArgs(connection: RemoteConnection, command: string, cwd?: string): string[] {
  if (connection.kind !== 'wsl') throw new RemoteConnectionError('This is not a WSL connection.');
  return ['-d', connection.host, ...(cwd ? ['--cd', cwd] : []), '--', 'sh', '-c', command];
}

/** The program and arguments that run `command` on the machine. */
export function remoteLaunch(connection: RemoteConnection, command: string, cwd?: string, options: SshOptions = {}): { executable: string; args: string[] } {
  return connection.kind === 'wsl'
    ? { executable: 'wsl.exe', args: wslCommandArgs(connection, command, cwd) }
    : { executable: 'ssh', args: sshCommandArgs(connection, command, cwd, options) };
}

/** The interactive shell line for any kind (typed into the terminal by the user's click). */
export function interactiveShellLine(connection: RemoteConnection): string {
  if (connection.kind === 'ssh') return sshInteractiveLine(connection);
  const name = /^[A-Za-z0-9._-]+$/.test(connection.host) ? connection.host : quoteFor(localQuoteShell(), connection.host);
  return `wsl.exe -d ${name}`;
}

/** Parse a saved list, dropping entries that no longer validate. */
export function parseConnections(raw: unknown): RemoteConnection[] {
  if (!Array.isArray(raw)) return [];
  const found: RemoteConnection[] = [];
  for (const entry of raw.slice(0, REMOTE_LIMITS.connections)) {
    try {
      const connection = normalizeConnection(entry);
      if (typeof (entry as { id?: unknown })?.id === 'string' && ID.test((entry as { id: string }).id) && !found.some(item => item.id === connection.id)) found.push(connection);
    } catch { /* an entry that no longer validates is dropped */ }
  }
  return found;
}
