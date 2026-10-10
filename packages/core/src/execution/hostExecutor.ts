import { protectedCommand, type CommandLaunch } from './protectedCommand.js';
/**
 * Execute shell commands directly on the host filesystem.
 */
import { spawn } from 'node:child_process';
import { CommandResult, CommandRunOptions } from '../types/execution.js';
import { currentToolSignal } from '../services/agent/interrupt.js';
import { stopProcessTree } from '../utils/processTree.js';

/**
 * Run a command on the local host inside an inherited OS protection boundary.
 *
 * @param command Shell command to execute
 * @param opts Working directory, timeout, and tier label
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result with exit code and streams
 */
export function runOnHost(command: string, opts: CommandRunOptions): Promise<CommandResult> {
  let launch: CommandLaunch;
  try { launch = protectedCommand(command, { cwd: opts.cwd }); }
  catch (error) { return Promise.resolve({ exitCode: 1, stdout: '', stderr: error instanceof Error ? error.message : String(error), tier: 'blocked' }); }
  return runInterruptible(launch, opts, currentToolSignal());
}

function runInterruptible(launch: CommandLaunch, opts: CommandRunOptions, signal?: AbortSignal): Promise<CommandResult> {
  signal?.throwIfAborted();
  const child = spawn(launch.executable, launch.args, {
    shell: false, cwd: opts.cwd, windowsHide: true, detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stop = () => stopProcessTree(child);
  signal?.addEventListener('abort', stop, { once: true });
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    const maxBuffer = 1024 * 1024;
    const onStdout = (chunk: string) => {
      stdout += chunk;
      if (stdout.length > maxBuffer) { stdout = stdout.slice(0, maxBuffer); stop(); }
    };
    const onStderr = (chunk: string) => {
      stderr += chunk;
      if (stderr.length > maxBuffer) { stderr = stderr.slice(0, maxBuffer); stop(); }
    };
    const onClose = (status: number | null) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      resolve({ exitCode: status ?? 1, stdout, stderr, tier: opts.tier });
    };
    const timer = setTimeout(() => {
      // Still running at the time limit: hand it over when the caller takes it, stop it otherwise.
      const takenOver = child.exitCode === null && child.signalCode === null ? opts.atTimeLimit?.({ child, stdout, stderr }) : null;
      if (!takenOver) { stop(); return; }
      // The process is the new owner's now: this run no longer buffers its output, stops it or waits for it.
      child.stdout.off('data', onStdout);
      child.stderr.off('data', onStderr);
      child.off('close', onClose);
      signal?.removeEventListener('abort', stop);
      resolve(takenOver);
    }, opts.timeout * 1000);
    child.stdout.setEncoding('utf8').on('data', onStdout);
    child.stderr.setEncoding('utf8').on('data', onStderr);
    child.once('error', error => { stderr = error.message; });
    child.once('close', onClose);
  });
}
