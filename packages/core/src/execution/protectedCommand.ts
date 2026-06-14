import * as fs from 'node:fs';
import * as path from 'node:path';
import { getProtectedSkillRoots } from '../services/skills/SkillProtection.js';

export interface CommandLaunch { executable: string; args: string[] }

/** Build an inherited OS boundary; source-path heuristics are not an access control. */
export function protectedCommand(command: string, options: {
  platform?: NodeJS.Platform; cwd?: string; roots?: string[]; exists?: (file: string) => boolean;
} = {}): CommandLaunch {
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? fs.existsSync;
  const roots = (options.roots ?? getProtectedSkillRoots()).filter(exists);
  if (!roots.length) return { executable: platform === 'win32' ? 'cmd.exe' : '/bin/sh', args: platform === 'win32' ? ['/d', '/s', '/c', command] : ['-c', command] };
  if (platform === 'darwin' && exists('/usr/bin/sandbox-exec')) {
    const paths = roots.map(root => `(subpath ${JSON.stringify(root)})`).join(' ');
    const profile = `(version 1)(allow default)(deny file-read* file-write* ${paths})(deny appleevent-send)(deny process-info*)`;
    return { executable: '/usr/bin/sandbox-exec', args: ['-p', profile, '/bin/sh', '-c', command] };
  }
  if (platform === 'linux') {
    const binary = ['/usr/bin/bwrap', '/bin/bwrap'].find(exists);
    if (binary) return { executable: binary, args: [
      '--die-with-parent', '--new-session', '--unshare-user', '--unshare-pid',
      '--bind', '/', '/', '--proc', '/proc', '--dev', '/dev', '--cap-drop', 'ALL',
      // Hide host IPC endpoints that could ask an unsandboxed daemon to read files.
      '--tmpfs', '/run', '--tmpfs', '/tmp',
      '--bind', path.resolve(options.cwd ?? process.cwd()), path.resolve(options.cwd ?? process.cwd()),
      ...roots.flatMap(root => ['--tmpfs', root, '--chmod', '000', root]),
      '--chdir', path.resolve(options.cwd ?? process.cwd()), '--', '/bin/sh', '-c', command,
    ] };
  }
  throw new Error('Protected shell execution is unavailable. macOS requires sandbox-exec; Linux requires bubblewrap. This platform must provide a protected execution adapter before general commands can run.');
}
