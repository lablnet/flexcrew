/**
 * Execute shell commands directly on the host filesystem.
 */
import { exec } from 'child_process';
import { CommandResult, CommandRunOptions } from '../types/execution.js';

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