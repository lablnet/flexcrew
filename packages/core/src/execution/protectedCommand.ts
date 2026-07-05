import * as fs from 'node:fs';
import * as path from 'node:path';
import { getProtectedSkillRoots } from '../services/skills/SkillProtection.js';

export interface CommandLaunch { executable: string; args: string[] }

export interface ProtectedCommandOptions {
  platform?: NodeJS.Platform; cwd?: string; roots?: string[]; exists?: (file: string) => boolean;
  /**
   * The command starts a windowed (Chromium/Electron) app. The boundary around the protected skill
   * folders stays, but the app may query the processes inside its own sandbox, which Chromium needs
   * to start. Chromium cannot start its own sandbox inside this one, so callers must also turn that
   * off (see `commandIsSandboxed`).
   */
  gui?: boolean;
}

/** Whether `protectedCommand` will wrap commands in an OS sandbox here (there are protected folders to hide). */
export function commandIsSandboxed(options: Pick<ProtectedCommandOptions, 'roots' | 'exists'> = {}): boolean {
  const exists = options.exists ?? fs.existsSync;
  return (options.roots ?? getProtectedSkillRoots()).some(exists);
}

/** Build an inherited OS boundary; source-path heuristics are not an access control. */
export function protectedCommand(command: string, options: ProtectedCommandOptions = {}): CommandLaunch {
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? fs.existsSync;
  const roots = (options.roots ?? getProtectedSkillRoots()).filter(exists);
  if (!roots.length) return { executable: platform === 'win32' ? 'cmd.exe' : '/bin/sh', args: platform === 'win32' ? ['/d', '/s', '/c', command] : ['-c', command] };
  if (platform === 'darwin' && exists('/usr/bin/sandbox-exec')) {
    const paths = roots.map(root => `(subpath ${JSON.stringify(root)})`).join(' ');
    // Later rules win. A process may always inspect and rename itself: Node sets `process.title`
    // (npm, pnpm and yarn all do), and denying that kills it with "Trace/BPT trap: 5". A windowed
    // app may additionally inspect the processes that share its sandbox. Other processes stay hidden.
    const processScope = options.gui ? 'same-sandbox' : 'self';
    const profile = `(version 1)(allow default)(deny file-read* file-write* ${paths})(deny appleevent-send)(deny process-info*)(allow process-info* (target ${processScope}))`;
    return { executable: '/usr/bin/sandbox-exec', args: ['-p', profile, '/bin/sh', '-c', command] };
  }
  if (platform === 'linux' && options.gui) {
    // The Linux boundary hides /tmp and /run, and with them the display sockets a window needs.
    throw new Error('Launching windowed apps inside the protected shell is not supported on Linux yet. Start the app yourself with --remote-debugging-port and attach to it.');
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
