import { spawn } from 'node:child_process';
import { stopProcessTree } from '../../../utils/processTree.js';
import { remoteLaunch, resolveSshOptions, sshChildEnvironment, type RemoteConnection, type SshOptionsSource } from '../../remote/connection.js';
import type { TerminalProcess, TerminalProcessFactory } from '../../terminal/ports.js';

/**
 * Runs a command line on another machine (over ssh, or `wsl.exe`) in the given folder and reports
 * its output and exit code like a local process. The command is the user's own: they chose it in
 * the Tests pane, on their own machine, as they would type it into a terminal there. Nothing is
 * read from this computer's environment except what ssh needs to find the user's agent and config.
 */
export function createRemoteProcessFactory(connection: RemoteConnection, source: SshOptionsSource = {}): TerminalProcessFactory {
  return {
    spawn({ command, cwd }): TerminalProcess {
      if (!command) throw new Error('A test run needs a command.');
      const ssh = resolveSshOptions(source);
      const launch = remoteLaunch(connection, command, cwd, ssh);
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(launch.executable, launch.args, {
        shell: false, detached: process.platform !== 'win32', windowsHide: true,
        env: sshChildEnvironment(process.env, ssh), stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.unref();
      let exited = false;
      let listener: ((code: number | null) => void) | undefined;
      let pending: { code: number | null } | undefined;
      const finish = (code: number | null) => {
        if (exited) return;
        exited = true;
        if (listener) listener(code); else pending = { code };
      };
      child.once('close', code => finish(code));
      child.once('error', () => finish(null));
      return {
        write() { /* no input: the run is not interactive */ },
        kill() { if (!exited) stopProcessTree(child); },
        onData(next) {
          child.stdout?.setEncoding('utf8').on('data', next);
          child.stderr?.setEncoding('utf8').on('data', next);
        },
        onExit(next) {
          listener = next;
          if (pending) next(pending.code);
        },
      };
    },
  };
}
