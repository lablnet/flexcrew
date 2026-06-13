import * as path from 'node:path';
import * as fs from 'node:fs';
import { getProtectedSkillRoots, isProtectedSkillPath } from '../services/skills/SkillProtection.js';
/**
 * Execute shell commands inside ephemeral Docker containers (network-isolated).
 */
import { execFileSync, execSync } from 'child_process';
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
  if (isProtectedSkillPath(opts.cwd)) return { exitCode: 1, stdout: '', stderr: 'Protected skill directories cannot be command workspaces.', tier: 'blocked' };
  const workspace = fs.realpathSync(opts.cwd);
  const masks = getProtectedSkillRoots().filter(root => fs.existsSync(root)).flatMap(root => {
    const relative = path.relative(workspace, root);
    return !relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
      ? [] : ['--tmpfs', `/app/${relative.split(path.sep).join('/')}:ro,noexec,nosuid,nodev,size=64k`];
  });
  const args = ['run', '--rm', '--cap-drop=ALL', '--security-opt=no-new-privileges',
    '--mount', `type=bind,src=${workspace},dst=/app`, '-w', '/app', '--network', 'none',
    ...masks, 'node:20-alpine', 'sh', '-c', command];

  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const output = execFileSync('docker', args, {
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
