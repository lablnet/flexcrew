/**
 * Execute shell commands directly on the host filesystem.
 */
import { exec, spawn } from 'node:child_process';
import { CommandResult, CommandRunOptions } from '../types/execution.js';
import { currentToolSignal } from '../services/agent/interrupt.js';
import { stopProcessTree } from '../utils/processTree.js';

/**
 * Run a command on the local host using child_process.exec.
 *
 * @param command Shell command to execute
 * @param opts Working directory, timeout, and tier label
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result with exit code and streams
 */
export function runOnHost(command: string, opts: CommandRunOptions): Promise<CommandResult> {
  const signal = currentToolSignal();
  if (signal) return runInterruptible(command, opts, signal);
  return new Promise((resolve) => {
    exec(
      command,
      { cwd: opts.cwd, timeout: opts.timeout * 1000 },
      (error, stdout, stderr) => {
        resolve({
          exitCode: error ? (error.code as number) ?? 1 : 0,
          stdout: stdout || '',
          stderr: stderr || '',
          tier: opts.tier,
        });
      }
    );
  });
}

function runInterruptible(command: string, opts: CommandRunOptions, signal: AbortSignal): Promise<CommandResult> {
  signal.throwIfAborted();
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  const child = spawn(command, {
    shell: true, cwd: opts.cwd, windowsHide: true, detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stop = () => stopProcessTree(child);
  const timer = setTimeout(stop, opts.timeout * 1000);
  signal.addEventListener('abort', stop, { once: true });
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    const maxBuffer = 1024 * 1024;
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
      if (stdout.length > maxBuffer) { stdout = stdout.slice(0, maxBuffer); stop(); }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
      if (stderr.length > maxBuffer) { stderr = stderr.slice(0, maxBuffer); stop(); }
    });
    child.once('error', error => { stderr = error.message; });
    child.once('close', status => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      resolve({ exitCode: status ?? 1, stdout, stderr, tier: opts.tier });
    });
  });
}
