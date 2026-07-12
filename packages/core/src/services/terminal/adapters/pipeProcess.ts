import { spawn } from 'node:child_process';
import { stopProcessTree } from '../../../utils/processTree.js';
import type { TerminalProcess, TerminalProcessFactory } from '../ports.js';

/** The user's shell and the arguments that make it run one command line. */
export function shellInvocation(
  command: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): { executable: string; args: string[] } {
  if (platform === 'win32') {
    return { executable: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', command] };
  }
  // A login shell reads the user's profile, which is where PATH additions (nvm, Homebrew) live.
  return { executable: env.SHELL || '/bin/sh', args: ['-l', '-c', command] };
}

/**
 * Runs a command line with the user's shell over pipes (no pty). Programs see no terminal, so
 * full-screen tools (vim, top) do not work here; a pty adapter can replace this one behind the
 * same port. This is the user's terminal, so it is deliberately not wrapped in the protected shell.
 */
export const pipeProcessFactory: TerminalProcessFactory = {
  spawn({ command, cwd, env }): TerminalProcess {
    if (!command) throw new Error('The pipe terminal runs one command at a time; it has no interactive shell.');
    const { executable, args } = shellInvocation(command, env);
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(executable, args, {
      cwd,
      env,
      shell: false,
      // Own process group, so Stop kills the whole tree (the shell and what it started).
      detached: process.platform !== 'win32',
      windowsHide: true,
      // Verbatim: cmd.exe parses the line itself.
      windowsVerbatimArguments: process.platform === 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    // Must not keep the host alive on quit; the manager kills it on shutdown.
    child.unref();
    child.stdin.on('error', () => {});

    let exited = false;
    let exitListener: ((code: number | null) => void) | undefined;
    let pendingExit: { code: number | null } | undefined;
    const finish = (code: number | null) => {
      if (exited) return;
      exited = true;
      if (exitListener) exitListener(code);
      else pendingExit = { code };
    };
    // `close` fires after the output streams have drained, so no output arrives after the exit.
    child.once('close', code => finish(code));
    // A spawn failure never emits `close`.
    child.once('error', () => finish(null));

    return {
      write(data) {
        if (!exited && child.stdin.writable) child.stdin.write(data);
      },
      kill() {
        if (!exited) stopProcessTree(child);
      },
      onData(listener) {
        child.stdout.setEncoding('utf8').on('data', listener);
        child.stderr.setEncoding('utf8').on('data', listener);
      },
      onExit(listener) {
        exitListener = listener;
        if (pendingExit) listener(pendingExit.code);
      },
    };
  },
};
