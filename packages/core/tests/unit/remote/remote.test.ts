import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import {
  RemoteConnectionError, interactiveShellLine, normalizeConnection, parseConnections, remoteLaunch, shellQuote, sshCommandArgs, sshInteractiveLine,
} from '../../../src/services/remote/connection.js';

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
    expect(args).toContain(`ControlPath=${path.join('/tmp/c', '%C')}`);
  });

  it('builds the interactive line for the terminal without batch mode, quoting what needs it', () => {
    const line = sshInteractiveLine(ssh({ identityFile: '/home/u/my keys/id', jumpHost: 'jump' }));
    expect(line.startsWith('ssh ')).toBe(true);
    // Typed into this computer's terminal: single quotes for a POSIX shell, double quotes for PowerShell or cmd.exe.
    expect(line).toContain(process.platform === 'win32' ? '"/home/u/my keys/id"' : "'/home/u/my keys/id'");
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
