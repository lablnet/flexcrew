import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RemoteConnectionError, interactiveShellLine, normalizeConnection, parseConnections, remoteLaunch, shellQuote, sshCommandArgs, sshInteractiveLine,
} from '../../../src/services/remote/connection.js';
import { LocalWorkspaceFs, RemoteWorkspaceFs, type RemoteExec } from '../../../src/services/remote/workspaceFs.js';

const ssh = (extra: Record<string, unknown> = {}) => normalizeConnection({ kind: 'ssh', name: 'Dev box', host: 'dev.example.com', ...extra }, () => 'conn-00000001');

describe('connections', () => {
  it('accepts a plain ssh host and a WSL distribution and keeps only what applies', () => {
    expect(ssh({ user: 'umer', port: '2222', identityFile: '/home/u/.ssh/id_ed25519', jumpHost: 'bastion:22' })).toEqual({
      id: 'conn-00000001', kind: 'ssh', name: 'Dev box', host: 'dev.example.com', user: 'umer', port: 2222, identityFile: '/home/u/.ssh/id_ed25519', jumpHost: 'bastion:22',
    });
    expect(normalizeConnection({ kind: 'wsl', name: 'Ubuntu', host: 'Ubuntu-22.04', user: 'ignored' }, () => 'conn-00000002')).toEqual({ id: 'conn-00000002', kind: 'wsl', name: 'Ubuntu', host: 'Ubuntu-22.04' });
  });

  it('refuses hosts and values that could become options or commands', () => {
    for (const bad of [
      { host: '-oProxyCommand=evil' }, { host: 'a b' }, { host: 'host;rm -rf /' }, { host: '$(id)' }, { host: '' },
      { user: '-x' }, { user: 'a b' }, { port: 0 }, { port: 70000 }, { port: 'x' }, { identityFile: 'relative/key' }, { identityFile: '-i/evil' }, { jumpHost: '-oProxyCommand=x' }, { jumpHost: 'a;b' },
      { name: '' }, { name: 'x'.repeat(61) }, { kind: 'telnet' },
    ]) expect(() => ssh(bad), JSON.stringify(bad)).toThrow(RemoteConnectionError);
    expect(() => normalizeConnection(null)).toThrow(RemoteConnectionError);
  });

  it('builds ssh arguments with the host after "--" and the working folder quoted', () => {
    const args = sshCommandArgs(ssh({ user: 'umer', port: 2200 }), 'ls -la', "/srv/my app's dir", { controlDir: '/tmp/c' });
    expect(args.slice(-3)).toEqual(['--', 'umer@dev.example.com', `cd '/srv/my app'\\''s dir' && ls -la`]);
    expect(args).toContain('BatchMode=yes');
    expect(args).toEqual(expect.arrayContaining(['-p', '2200', 'ControlMaster=auto']));
    expect(args.some(arg => arg.startsWith('ControlPath=/tmp/c/'))).toBe(true);
  });

  it('builds the interactive line for the terminal without batch mode, quoting what needs it', () => {
    const line = sshInteractiveLine(ssh({ identityFile: '/home/u/my keys/id', jumpHost: 'jump' }));
    expect(line.startsWith('ssh ')).toBe(true);
    expect(line).toContain("'/home/u/my keys/id'");
    expect(line).not.toContain('BatchMode');
    expect(line.endsWith('-- dev.example.com')).toBe(true);
    expect(interactiveShellLine(normalizeConnection({ kind: 'wsl', name: 'U', host: 'Ubuntu' }))).toBe('wsl.exe -d Ubuntu');
  });

  it('launches WSL with wsl.exe and SSH with ssh', () => {
    expect(remoteLaunch(normalizeConnection({ kind: 'wsl', name: 'U', host: 'Ubuntu' }), 'pwd', '/home/u')).toEqual({ executable: 'wsl.exe', args: ['-d', 'Ubuntu', '--cd', '/home/u', '--', 'sh', '-c', 'pwd'] });
    expect(remoteLaunch(ssh(), 'pwd').executable).toBe('ssh');
  });

  it('quotes anything for a POSIX shell and refuses a null byte', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(() => shellQuote('a\0b')).toThrow();
  });

  it('keeps valid saved entries with ids and drops the rest', () => {
    const list = parseConnections([
      { id: 'conn-aaaaaaaa', kind: 'ssh', name: 'A', host: 'a.example.com' },
      { id: 'conn-aaaaaaaa', kind: 'ssh', name: 'Dup', host: 'b.example.com' },
      { id: 'nope', kind: 'ssh', name: 'B', host: 'b.example.com' },
      { id: 'conn-bbbbbbbb', kind: 'ssh', name: 'Bad', host: '-oEvil' },
      'junk',
    ]);
    expect(list.map(item => item.id)).toEqual(['conn-aaaaaaaa']);
    expect(parseConnections('x')).toEqual([]);
  });
});

/** A local shell stands in for the remote machine: the same command lines run, so quoting and flow are tested for real. */
const localShell: RemoteExec = (command, input) => new Promise(resolve => {
  const child = spawn('sh', ['-c', command], { stdio: ['pipe', 'pipe', 'pipe'] });
  const out: Buffer[] = [];
  let stderr = '';
  child.stdout.on('data', chunk => out.push(chunk));
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  child.on('close', code => resolve({ code: code ?? 1, stdout: Buffer.concat(out), stderr }));
  child.stdin.on('error', () => undefined);
  child.stdin.end(input);
});

describe('remote workspace filesystem (over a local shell)', () => {
  it('behaves like the local one for stat, read, write and list, including awkward names and binary data', async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'remote-fs-')));
    const remote = new RemoteWorkspaceFs(localShell);
    const local = new LocalWorkspaceFs();
    const awkward = path.join(root, "it's a file $(x).txt");
    const bytes = Buffer.from([0, 1, 2, 255, 254, 10, 13, 0]);

    expect(await remote.stat(path.join(root, 'missing'))).toBeNull();
    await remote.writeFile(awkward, bytes);
    expect(fs.readFileSync(awkward)).toEqual(bytes);
    expect(await remote.readFile(awkward)).toEqual(bytes);
    const info = await remote.stat(awkward);
    expect(info).toMatchObject({ kind: 'file', size: bytes.length });
    expect(Math.abs(info!.mtimeMs - (await local.stat(awkward))!.mtimeMs)).toBeLessThan(2000);
    expect(await remote.stat(root)).toMatchObject({ kind: 'directory' });

    fs.mkdirSync(path.join(root, 'sub'));
    fs.writeFileSync(path.join(root, '.hidden'), 'x');
    const listed = (await remote.list(root)).sort((a, b) => a.name.localeCompare(b.name));
    expect(listed).toEqual((await local.list(root)).sort((a, b) => a.name.localeCompare(b.name)));
    expect(listed.find(entry => entry.name === 'sub')?.kind).toBe('directory');

    // Overwrite replaces the file; no temporary file is left behind.
    await remote.writeFile(awkward, Buffer.from('second'));
    expect(fs.readFileSync(awkward, 'utf8')).toBe('second');
    expect(fs.readdirSync(root).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('refuses to read a folder or a file over the limit, and reports a failed write without leaving a temp file', async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'remote-fs-')));
    const remote = new RemoteWorkspaceFs(localShell);
    fs.writeFileSync(path.join(root, 'big.txt'), 'x'.repeat(100));
    await expect(remote.readFile(root)).rejects.toThrow(/not a file/);
    await expect(remote.readFile(path.join(root, 'big.txt'), 10)).rejects.toThrow(/larger than/);
    await expect(remote.writeFile(path.join(root, 'no-such-dir', 'f.txt'), Buffer.from('x'))).rejects.toThrow(/Could not write/);
    expect(fs.readdirSync(root)).toEqual(['big.txt']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
