/**
 * The desktop's interactive shell: a real pty (`node-pty`), so full-screen programs, colours,
 * prompts and Ctrl+C behave as in any terminal. Implements core's `TerminalProcessFactory` port;
 * the manager, limits and lifetime stay in core.
 */
import * as pty from 'node-pty';
import { privateProcessLaunch } from '@flexcrew/core/services/privacy/processBoundary.js';
import type { TerminalProcess, TerminalProcessFactory } from '@flexcrew/core/services/terminal/ports.js';

const DEFAULT_SIZE = { cols: 100, rows: 28 };

/** The user's shell and its arguments for an interactive session. */
export function interactiveShell(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): { file: string; args: string[] } {
  if (platform === 'win32') return { file: env.ComSpec || 'cmd.exe', args: [] };
  // A login shell reads the user's profile, where PATH additions (nvm, Homebrew) live.
  return { file: env.SHELL || '/bin/sh', args: ['-l'] };
}

export const ptyShellFactory: TerminalProcessFactory = {
  spawn({ cwd, env, cols, rows }): TerminalProcess {
    const shell = interactiveShell(env);
    const { file, args } = privateProcessLaunch(shell.file, shell.args, cwd);
    const child = pty.spawn(file, args, {
      name: 'xterm-256color',
      cols: cols ?? DEFAULT_SIZE.cols,
      rows: rows ?? DEFAULT_SIZE.rows,
      cwd,
      // The allowlisted environment from core, plus what tells programs they are in a terminal.
      env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' } as Record<string, string>,
    });
    let exited = false;
    return {
      write(data) {
        if (!exited) child.write(data);
      },
      resize(nextCols, nextRows) {
        if (exited) return;
        try {
          child.resize(nextCols, nextRows);
        } catch {
          // The shell ended between the check and the call.
        }
      },
      kill() {
        if (exited) return;
        try {
          child.kill();
        } catch {
          // Already gone.
        }
      },
      onData(listener) {
        child.onData(listener);
      },
      onExit(listener) {
        child.onExit(({ exitCode, signal }) => {
          exited = true;
          listener(signal ? null : exitCode);
        });
      },
    };
  },
};
