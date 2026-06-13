import { describe, expect, it } from 'vitest';
import { protectedCommand } from '../../../src/execution/protectedCommand.js';
import { protectSkillRoot } from '../../../src/services/skills/SkillProtection.js';
import { protectedGuestCommand } from '../../../src/execution/protectedGuestCommand.js';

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
  it('fails closed when an OS protection adapter is missing', () => {
    expect(() => protectedCommand(command, { platform: 'win32', roots: ['C:\\skills'], exists: () => true })).toThrow('protected execution adapter');
    expect(() => protectedCommand(command, { platform: 'darwin', roots: ['/private/skills'], exists: file => file !== '/usr/bin/sandbox-exec' })).toThrow('sandbox-exec');
  });
  it('masks private subtrees in a guest before dropping mount privileges', () => {
    protectSkillRoot('/workspace/.flexcrew/skills');
    const launch = protectedGuestCommand(command, '/workspace');
    expect(launch).toContain('unshare --mount --pid');
    expect(launch).toContain('/workspace/.flexcrew/skills');
    expect(launch).toContain('setpriv --bounding-set=-all');
  });
});
