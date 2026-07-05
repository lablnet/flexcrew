import { spawn } from 'node:child_process';
import { commandIsSandboxed, protectedCommand } from '../../../execution/protectedCommand.js';
import { appBaseEnvironment } from '../launchEnvironment.js';
import { stopProcessTree } from '../../../utils/processTree.js';
import type { AppProcess, AppProcessLauncher } from '../ports.js';

const OUTPUT_TAIL_CHARS = 8_000;

/**
 * Starts the approved command inside the same OS boundary as other agent shell tools
 * (`protectedCommand` in its windowed-app form, so private skill packages stay unreadable) as the leader of its own process group, which lets the
 * whole tree (shell, dev server, Electron, renderers) be killed together.
 */
export const nodeProcessLauncher: AppProcessLauncher = {
  unsupportedReason() {
    try {
      protectedCommand('true', { gui: true });
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  },
  launchesAreSandboxed: () => commandIsSandboxed(),
  baseEnvironment: () => appBaseEnvironment(),
  async start({ command, cwd, env }): Promise<AppProcess> {
    const launch = protectedCommand(command, { cwd, gui: true });
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(launch.executable, launch.args, {
      cwd,
      env,
      shell: false,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let tail = '';
    const collect = (chunk: Buffer) => {
      tail = (tail + chunk.toString('utf8')).slice(-OUTPUT_TAIL_CHARS);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);

    let exited = false;
    const exitedPromise = new Promise<number | null>((resolve) => {
      child.once('exit', (code) => {
        exited = true;
        resolve(code);
      });
      // A spawn failure never emits `exit`.
      child.once('error', () => {
        exited = true;
        resolve(null);
      });
    });
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    // The app must not keep a CLI process alive; the manager kills it on shutdown.
    child.unref();
    (child.stdout as { unref?: () => void }).unref?.();
    (child.stderr as { unref?: () => void }).unref?.();

    return {
      pid: child.pid,
      exited: exitedPromise,
      hasExited: () => exited,
      kill: () => stopProcessTree(child),
      output: () => tail,
    };
  },
};
