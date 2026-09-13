/**
 * Saved SSH passwords. FlexCrew never types a password into a terminal and never puts one in an
 * argument: ssh asks a helper program (`SSH_ASKPASS`), and the helper reads the saved password from
 * the environment of that one ssh process. The helper answers a prompt that asks for a password or a
 * passphrase and refuses everything else (for example "Are you sure you want to continue connecting?"),
 * so an unknown host key still fails instead of being accepted for the user.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { remoteControlDir } from './controlDir.js';
import { connectionAddressKey, type RemoteConnection, type SshOptions } from './connection.js';

/** The saved password of a machine, or null. Supplied by the host (the desktop keeps them OS-encrypted). */
export type SshSecretProvider = (connectionId: string, addressKey: string) => string | null;

let provider: SshSecretProvider | null = null;

export function setSshSecretProvider(next: SshSecretProvider | null): void {
  provider = next;
}

const POSIX_SCRIPT = `#!/bin/sh
# Printed to ssh only for a password or passphrase prompt; anything else (host key questions) fails.
case "$1" in
  *[Pp]assword*|*[Pp]assphrase*) printf '%s\\n' "$FLEXCREW_ASKPASS_VALUE" ;;
  *) exit 1 ;;
esac
`;
// Windows: the prompt text (argument 1) comes from the server and cmd.exe would parse `&`, `|`, `>` or `%VAR%` in it,
// so this script never reads it. The value is read from the environment inside PowerShell, so cmd never parses it
// either. Server-supplied prompts cannot reach it anyway: keyboard-interactive is switched off for these calls
// (`sshBaseArgs`), so the only questions left are the password and the key passphrase; a host-key question gets a
// wrong answer and fails.
const WINDOWS_SCRIPT = `@echo off\r\n"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -Command "[Console]::Out.WriteLine($env:FLEXCREW_ASKPASS_VALUE)"\r\n`;

/** Write the helper next to the control sockets (a private folder) and return its path; null when there is no such folder. */
export function ensureAskpassScript(directory: string | null | undefined = remoteControlDir(), platform: NodeJS.Platform = process.platform, localAppData: string | undefined = process.env.LOCALAPPDATA): string | null {
  const dir = directory ?? (platform === 'win32' && localAppData ? path.join(localAppData, 'FlexCrew', 'ssh') : undefined);
  if (!dir) return null;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, platform === 'win32' ? 'askpass.cmd' : 'askpass.sh');
    const content = platform === 'win32' ? WINDOWS_SCRIPT : POSIX_SCRIPT;
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) fs.writeFileSync(file, content, { mode: 0o700 });
    fs.chmodSync(file, 0o700);
    return file;
  } catch {
    return null;
  }
}

/**
 * How to reach a saved machine: the control socket folder, and the user's saved password when there
 * is one. WSL needs neither a password nor ssh options.
 */
export function sshOptionsFor(connection: RemoteConnection): SshOptions {
  const options: SshOptions = { controlDir: remoteControlDir() };
  // With a jump host, the password prompts of the jump host and of the target look alike: the saved one is for the target only, so it is not offered.
  if (connection.kind !== 'ssh' || !provider || connection.jumpHost) return options;
  const secret = provider(connection.id, connectionAddressKey(connection));
  const script = secret ? ensureAskpassScript() : null;
  return secret && script ? { ...options, askpass: { script, secret } } : options;
}
