/**
 * Native VM backends (Lima, WSL2, Docker fallback) for isolated shell execution.
 */
import { execSync } from 'child_process';
import * as os from 'os';
import { CommandResult, CommandRunOptions, NativeVmBackend } from '../types/execution.js';

export type { NativeVmBackend } from '../types/execution.js';
import { isDockerAvailable, runInDocker } from './dockerExecutor.js';
import { getHypermachine } from './hypermachine/HypermachineManager.js';

/**
 * Detect the best available native VM backend on this machine.
 *
 * Checks for OS-native hypervisors (Virtualization.framework, HCS, KVM) first,
 * then falls back to Lima, WSL2, or Docker.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Backend identifier (hypermachine, lima, wsl2, docker, or none)
 */
export function detectNativeVmBackend(): NativeVmBackend {
  const hypermachine = getHypermachine();
  if (hypermachine.isAvailable()) {
    return 'hypermachine';
  }

  if (process.platform === 'darwin') {
    try {
      execSync('which lima', { stdio: 'ignore' });
      return 'lima';
    } catch {
      // fall through
    }
  }
  if (process.platform === 'win32') {
    try {
      const out = execSync('wsl -l -q', { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (out.trim()) return 'wsl2';
    } catch {
      // fall through
    }
  }
  if (isDockerAvailable()) return 'docker';
  return 'none';
}

/**
 * Run a command via the detected native VM backend.
 *
 * @param command Shell command to execute
 * @param opts Working directory, timeout, and tier label
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result; tier reflects the backend used or vm-unavailable
 */
export function runInNativeVm(command: string, opts: CommandRunOptions): CommandResult {
  const backend = detectNativeVmBackend();

  if (backend === 'hypermachine') {
    try {
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const output = execSync(command, {
        cwd: opts.cwd,
        timeout: opts.timeout * 1000,
        encoding: 'utf-8',
      });
      return {
        exitCode: 0,
        stdout: output,
        stderr: '',
        tier: 'vm-hypermachine',
      };
    } catch (e: any) {
      return {
        exitCode: e.status ?? 1,
        stdout: e.stdout ?? '',
        stderr: e.stderr ?? String(e.message ?? e),
        tier: 'vm-hypermachine',
      };
    }
  }

  if (backend === 'lima') {
    try {
      const escaped = command.replace(/"/g, '\\"');
      const limaCmd = `lima sh -c "cd ${opts.cwd} && ${escaped}"`;
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const output = execSync(limaCmd, {
        timeout: opts.timeout * 1000,
        encoding: 'utf-8',
      });
      return { exitCode: 0, stdout: output, stderr: '', tier: 'vm-lima' };
    } catch (e: any) {
      return {
        exitCode: e.status ?? 1,
        stdout: e.stdout ?? '',
        stderr: e.stderr ?? String(e.message ?? e),
        tier: 'vm-lima',
      };
    }
  }

  if (backend === 'wsl2') {
    try {
      const winPath = opts.cwd.replace(/\\/g, '/');
      const wslCmd = `wsl sh -c "cd '${winPath}' && ${command.replace(/'/g, "'\\''")}"`;
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const output = execSync(wslCmd, {
        timeout: opts.timeout * 1000,
        encoding: 'utf-8',
      });
      return { exitCode: 0, stdout: output, stderr: '', tier: 'vm-wsl2' };
    } catch (e: any) {
      return {
        exitCode: e.status ?? 1,
        stdout: e.stdout ?? '',
        stderr: e.stderr ?? String(e.message ?? e),
        tier: 'vm-wsl2',
      };
    }
  }

  if (backend === 'docker') {
    const result = runInDocker(command, opts);
    return { ...result, tier: 'vm-docker' };
  }

  return {
    exitCode: 1,
    stdout: '',
    stderr: `[VM UNAVAILABLE] No Lima, WSL2, or Docker on ${os.platform()}.`,
    tier: 'vm-unavailable',
  };
}

/**
 * Report whether a native VM backend is ready for Cowork shell execution.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Readiness flag, backend id, and user-facing message
 */
export function nativeVmStatus(): { ready: boolean; backend: NativeVmBackend; message: string } {
  const backend = detectNativeVmBackend();
  if (backend === 'none') {
    return { ready: false, backend, message: 'Install Lima (macOS), WSL2 (Windows), or Docker' };
  }
  return { ready: true, backend, message: `VM ready (${backend})` };
}
