import { describe, expect, it } from 'vitest';
import { commandIsSandboxed, protectedCommand } from '../../../src/execution/protectedCommand.js';
import { buildSeatbeltProfile } from '../../../src/execution/seatbeltProfile.js';
import * as path from 'node:path';
import { guestMaskPaths, protectedGuestCommand } from '../../../src/execution/protectedGuestCommand.js';

describe('OS protection for general commands', () => {
  const command = 'python3 -c "read_a_constructed_path_and_encode_it()"';
  it('denies private paths to the entire macOS process tree instead of matching command text', () => {
    const launch = protectedCommand(command, { platform: 'darwin', roots: ['/private/skills'], exists: () => true });
    expect(launch.executable).toBe('/usr/bin/sandbox-exec');
    expect(launch.args[1]).toContain('(deny file-read* file-write* (subpath "/private/skills"))');
    expect(launch.args.at(-1)).toBe(command);
  });
  it('masks private Linux mounts and host IPC with dropped capabilities', () => {
    const launch = protectedCommand(command, { platform: 'linux', roots: ['/private/skills'], cwd: '/workspace', exists: () => true });
    expect(launch.executable).toBe('/usr/bin/bwrap');
    expect(launch.args).toContain('--unshare-pid');
    expect(launch.args.join(' ')).toContain('--tmpfs /private/skills --chmod 000 /private/skills');
    expect(launch.args.join(' ')).toContain('--cap-drop ALL');
  });
  it('denies by default on macOS and allows only what development needs', () => {
    const options = { platform: 'darwin' as const, roots: ['/private/skills'], exists: () => true };
    const plain = protectedCommand(command, options).args[1];
    expect(plain.startsWith('(version 1)(deny default)')).toBe(true);
    expect(plain).not.toContain('(allow default)');
    // Processes may see only their own sandbox (Node needs this to set process.title).
    expect(plain).toContain('(allow process-info* (target same-sandbox))');
    // Nothing allows launching apps, launchd jobs or Apple Events, so those stay refused.
    for (const operation of ['lsopen', 'job-creation', 'appleevent-send']) expect(plain).not.toContain(operation);
    expect(commandIsSandboxed(options)).toBe(true);
    expect(commandIsSandboxed({ roots: [], exists: () => true })).toBe(false);
  });
  it('gives a windowed app device and port access on top, with the same private-path denial', () => {
    const options = { platform: 'darwin' as const, roots: ['/private/skills'], exists: () => true };
    const plain = protectedCommand(command, options).args[1];
    const gui = protectedCommand(command, { ...options, gui: true }).args[1];
    for (const rule of ['(allow iokit-open*)', '(allow mach-register)']) {
      expect(gui).toContain(rule);
      expect(plain).not.toContain(rule);
    }
    expect(gui).toContain('(deny file-read* file-write* (subpath "/private/skills"))');
  });
  it('stops parent folders of a private path from being renamed away', () => {
    const profile = buildSeatbeltProfile({ roots: ['/Users/me/.flexcrew/skills', '/Users/me/work/.flexcrew/skills'] });
    expect(profile).toContain('(deny file-write-unlink (literal "/Users/me/.flexcrew") (literal "/Users/me") (literal "/Users") (literal "/Users/me/work/.flexcrew") (literal "/Users/me/work"))');
    // The denials come last so they override the broad file allowances.
    expect(profile.indexOf('(deny file-read*')).toBeGreaterThan(profile.indexOf('(allow file-write*)'));
    expect(buildSeatbeltProfile({ roots: ['/x'] })).not.toContain('file-write-unlink');
  });
  it('refuses windowed apps on Linux, where the boundary hides the display sockets', () => {
    expect(() => protectedCommand(command, { platform: 'linux', roots: ['/private/skills'], exists: () => true, gui: true })).toThrow('not supported on Linux');
  });
  it('fails closed when an OS protection adapter is missing', () => {
    expect(() => protectedCommand(command, { platform: 'win32', roots: ['C:\\skills'], exists: () => true })).toThrow('protected execution adapter');
    expect(() => protectedCommand(command, { platform: 'darwin', roots: ['/private/skills'], exists: file => file !== '/usr/bin/sandbox-exec' })).toThrow('sandbox-exec');
  });
  it('masks private subtrees in a guest before dropping mount privileges', () => {
    const launch = protectedGuestCommand(command, ['/workspace/.flexcrew/skills']);
    expect(launch).toContain('unshare --mount --pid');
    expect(launch).toContain('/workspace/.flexcrew/skills');
    expect(launch).toContain('setpriv --bounding-set=-all');
  });
  it('finds the protected folders inside the guest for a Unix host and for a Windows host', () => {
    expect(guestMaskPaths(['/p/.flexcrew/skills', '/elsewhere/skills', '/p'], '/p', '/p', path.posix)).toEqual(['/p/.flexcrew/skills']);
    // A Windows host shares H:\p as /mnt/flexcrew/workspace: its roots must land there, with forward slashes.
    expect(guestMaskPaths(['H:\\p\\.flexcrew\\skills', 'H:\\other\\skills', 'C:\\p\\skills'], 'H:\\p', '/mnt/flexcrew/workspace', path.win32)).toEqual(['/mnt/flexcrew/workspace/.flexcrew/skills']);
  });
});
