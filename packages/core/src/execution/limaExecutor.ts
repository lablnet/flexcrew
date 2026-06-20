import { execFileSync } from 'node:child_process';
import { runInDocker } from './dockerExecutor.js';
import { getVmConfiguration } from './vmConfiguration.js';
import type { CommandRunOptions } from '../types/execution.js';

/** Lima carries fixed Docker argv; agent commands execute inside an isolated container. */
export function limaTransport() {
  return { executable: 'limactl', prefix: ['shell', '--preserve-env=false', getVmConfiguration().instance, 'docker'] };
}

export function isLimaAvailable(): boolean {
  try {
    const transport = limaTransport();
    execFileSync(transport.executable, [...transport.prefix, 'info', '--format', '{{.ServerVersion}}'], {
      stdio: 'ignore', timeout: 1500,
    });
    return true;
  } catch { return false; }
}

export function runInLima(command: string, opts: CommandRunOptions) {
  return { ...runInDocker(command, opts, limaTransport()), tier: 'vm-lima' };
}
