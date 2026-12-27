import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureAskpassScript, setSshSecretProvider, sshOptionsFor } from '../../../src/services/remote/askpass.js';
import { connectionAddressKey, normalizeConnection, resolveSshOptions, sshChildEnvironment, sshCommandArgs } from '../../../src/services/remote/connection.js';
import { nodeRemoteExec } from '../../../src/services/remote/remoteExec.js';

const posix = process.platform !== 'win32';
const ssh = normalizeConnection({ kind: 'ssh', name: 'Box', host: 'box.example.com', user: 'me' }, () => 'conn-00000001');
const wsl = normalizeConnection({ kind: 'wsl', name: 'Ubuntu', host: 'Ubuntu' }, () => 'conn-00000002');

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-askpass-')); });
afterEach(() => { setSshSecretProvider(null); fs.rmSync(dir, { recursive: true, force: true }); });

describe.runIf(posix)('the askpass helper', () => {
  const ask = (script: string, prompt: string) => spawnSync(script, [prompt], { env: { FLEXCREW_ASKPASS_VALUE: 's3cret p@ss' }, encoding: 'utf8' });

  it('is written once, private to the user and executable', () => {
    const script = ensureAskpassScript(dir)!;
    expect(script).toBe(path.join(dir, 'askpass.sh'));
    expect(fs.statSync(script).mode & 0o777).toBe(0o700);
    expect(ensureAskpassScript(dir)).toBe(script);
  });

  it('answers a password or passphrase prompt and refuses every other question', () => {
    const script = ensureAskpassScript(dir)!;
    expect(ask(script, 'me@box.example.com\'s password: ')).toMatchObject({ status: 0, stdout: 's3cret p@ss\n' });
    expect(ask(script, 'Enter passphrase for key \'/home/me/.ssh/id_ed25519\': ')).toMatchObject({ status: 0, stdout: 's3cret p@ss\n' });
    // A host key question must fail rather than be answered with the password.
    expect(ask(script, 'Are you sure you want to continue connecting (yes/no/[fingerprint])? ')).toMatchObject({ status: 1, stdout: '' });
  });

  it('does not put the secret in a file or an argument', () => {
    ensureAskpassScript(dir);
    expect(fs.readFileSync(path.join(dir, 'askpass.sh'), 'utf8')).not.toContain('s3cret');
  });
});

describe('the Windows askpass helper', () => {
  it('never reads the prompt text and never puts the secret in the file, so cmd.exe has nothing server-supplied to parse', () => {
    const script = ensureAskpassScript(dir, 'win32')!;
    const text = fs.readFileSync(script, 'utf8');
    expect(path.basename(script)).toBe('askpass.cmd');
    expect(text).not.toMatch(/%1|%\*|%~/);
    expect(text).toContain('$env:FLEXCREW_ASKPASS_VALUE');
    expect(text).not.toContain('findstr');
  });
});

describe('ssh with a saved password', () => {
  const askpass = { script: '/private/ssh/askpass.sh', secret: 'pw' };

  it('lets ssh ask, once, instead of BatchMode, and keeps the secret out of the arguments', () => {
    const args = sshCommandArgs(ssh, 'echo hi', undefined, { askpass });
    expect(args).toEqual(expect.arrayContaining(['-o', 'BatchMode=no', 'NumberOfPasswordPrompts=1']));
    // A server cannot send its own prompt text to the helper.
    expect(args).toEqual(expect.arrayContaining(['KbdInteractiveAuthentication=no', 'StrictHostKeyChecking=yes']));
    expect(sshCommandArgs(ssh, 'echo hi')).not.toContain('KbdInteractiveAuthentication=no');
    expect(args).not.toContain('BatchMode=yes');
    expect(args.join(' ')).not.toContain('pw');
    expect(sshCommandArgs(ssh, 'echo hi')).toEqual(expect.arrayContaining(['BatchMode=yes']));
  });

  it('hands the helper to that one ssh process through its environment only', () => {
    const env = sshChildEnvironment({ PATH: '/bin', HOME: '/h', OPENAI_API_KEY: 'sk-secret' }, { askpass });
    expect(env).toMatchObject({ SSH_ASKPASS: askpass.script, SSH_ASKPASS_REQUIRE: 'force', FLEXCREW_ASKPASS_VALUE: 'pw', PATH: '/bin' });
    expect(env.DISPLAY).toBeTruthy();
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(sshChildEnvironment({ PATH: '/bin', FLEXCREW_ASKPASS_VALUE: 'leak' }, {}).FLEXCREW_ASKPASS_VALUE).toBeUndefined();
  });

  it('is used only for an ssh machine that has a saved password, and is looked up when ssh runs', () => {
    expect(sshOptionsFor(ssh).askpass).toBeUndefined();
    let saved: string | null = null;
    setSshSecretProvider((id, addressKey) => (id === ssh.id && addressKey === connectionAddressKey(ssh) ? saved : null));
    const later = () => sshOptionsFor(ssh);
    expect(resolveSshOptions(later).askpass).toBeUndefined();
    saved = 'typed once';
    if (posix) expect(resolveSshOptions(later).askpass).toMatchObject({ secret: 'typed once' });
    expect(sshOptionsFor(wsl).askpass).toBeUndefined();
    // The saved password is the target's, never offered to a jump host's prompt.
    if (posix) expect(sshOptionsFor({ ...ssh, jumpHost: 'jump.example.com' }).askpass).toBeUndefined();
  });
});

describe.runIf(posix)('a real ssh process', () => {
  it('gets the helper variables and BatchMode=no (a fake ssh prints what it received)', async () => {
    const shim = path.join(dir, 'ssh');
    fs.writeFileSync(shim, '#!/bin/sh\necho "ASKPASS=$SSH_ASKPASS REQUIRE=$SSH_ASKPASS_REQUIRE VALUE=$FLEXCREW_ASKPASS_VALUE KEY=$OPENAI_API_KEY"\necho "ARGS=$*"\n', { mode: 0o755 });
    const original = process.env.PATH;
    process.env.PATH = `${dir}:${original}`;
    process.env.OPENAI_API_KEY = 'sk-should-not-leak';
    try {
      const result = await nodeRemoteExec(ssh, { ssh: () => ({ askpass: { script: '/p/askpass.sh', secret: 'pw!' } }) })('true');
      const text = result.stdout.toString('utf8');
      expect(text).toContain('ASKPASS=/p/askpass.sh REQUIRE=force VALUE=pw! KEY=\n');
      expect(text).toContain('BatchMode=no');
      expect(text).not.toContain('sk-should-not-leak');
      expect(text.split('ARGS=')[1]).not.toContain('pw!');
    } finally {
      process.env.PATH = original;
      delete process.env.OPENAI_API_KEY;
    }
  });
});

describe('askpass folder for Windows', () => {
  it('uses the folder the caller passes in, and nothing when there is none', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'askpass-win-'));
    const script = ensureAskpassScript(null, 'win32', base);
    expect(script).toBe(path.join(base, 'FlexCrew', 'ssh', 'askpass.cmd'));
    // No LOCALAPPDATA ('' and not undefined: undefined would fall back to this computer's own).
    expect(ensureAskpassScript(null, 'win32', '')).toBeNull();
  });
});
