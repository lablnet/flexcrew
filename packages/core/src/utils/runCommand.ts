import { spawnSync } from 'child_process';
import { SyncCommandResult } from '../types/command.js';

export type { SyncCommandResult } from '../types/command.js';

export function runCommand(
  command: string,
  cwd: string,
  timeoutMs: number = 30_000,
): SyncCommandResult {
  try {
    const proc = spawnSync(command, {
      cwd,
      encoding: 'utf-8',
      timeout: timeoutMs,
      shell: true,
      maxBuffer: 10 * 1024 * 1024,
    });

    return {
      exitCode: proc.status ?? (proc.error ? 1 : 0),
      stdout: proc.stdout || '',
      stderr: proc.stderr || '',
      timedOut: proc.error?.message?.includes('ETIMEDOUT') ?? false,
    };
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return {
      exitCode: 1,
      stdout: '',
      stderr: message,
      timedOut: message.includes('ETIMEDOUT'),
    };
  }
}

export function formatCommandOutput(
  label: string,
  command: string,
  result: SyncCommandResult,
  maxStdout = 8000,
  maxStderr = 4000,
): string {
  const status = result.timedOut
    ? '[TIMEOUT]'
    : result.exitCode === 0
      ? '[OK]'
      : '[FAIL]';

  let out = `Command: ${command}\nExit: ${result.exitCode}\n${status} ${label}\n`;
  if (result.stdout) {
    out += `STDOUT:\n${result.stdout.slice(0, maxStdout)}\n`;
  }
  if (result.stderr) {
    out += `STDERR:\n${result.stderr.slice(0, maxStderr)}`;
  }
  return out.trim();
}