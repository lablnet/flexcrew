/**
 * Execute shell commands inside ephemeral Docker containers (network-isolated).
 */
import { execSync } from 'child_process';
import { CommandResult, CommandRunOptions } from '../types/execution.js';

/**
 * Check whether Docker is available and responding.
 *
 * @returns True if `docker ps` succeeds
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function isDockerAvailable(): boolean {
  try {
    execSync('docker ps', { stdio: 'ignore', timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Run a command in a one-off Docker container with the workspace mounted.
 *
 * @param command Shell command to execute inside the container
 * @param opts Working directory (host path), timeout, and tier label
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result with exit code and captured output
 */
export function runInDocker(command: string, opts: CommandRunOptions): CommandResult {
  const containerName = `flexcrew_sandbox_${Date.now()}`;
  const workspacePathInContainer = '/app';
  const escapedCommand = command.replace(/"/g, '\\"');

  const dockerCmd =
    `docker run --rm --name ${containerName} ` +
    `-v "${opts.cwd}":"${workspacePathInContainer}" ` +
    `-w "${workspacePathInContainer}" ` +
    `--network none ` +
    `node:20-alpine sh -c "${escapedCommand}"`;

  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const output = execSync(dockerCmd, {
      timeout: opts.timeout * 1000,
      encoding: 'utf-8',
    });
    return { exitCode: 0, stdout: output, stderr: '', tier: 'docker' };
  } catch (e: any) {
    return {
      exitCode: e.status ?? 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? String(e.message ?? e),
      tier: 'docker',
    };
  }
}
