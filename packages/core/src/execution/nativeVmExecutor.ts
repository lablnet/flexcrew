/** Explicit provider selection; unavailable providers never execute on the host. */
import type { CommandResult, CommandRunOptions, NativeVmBackend } from '../types/execution.js';
import { isDockerAvailable, runInDocker } from './dockerExecutor.js';
import { isLimaAvailable, runInLima } from './limaExecutor.js';
import { getHypermachine } from './hypermachine/HypermachineManager.js';
import { getVmConfiguration } from './vmConfiguration.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { limaTransport } from './limaExecutor.js';
export type { NativeVmBackend } from '../types/execution.js';

export function nativeVmStatus(probes = { docker: isDockerAvailable, lima: isLimaAvailable }): { ready: boolean; backend: NativeVmBackend; message: string } {
  try {
    const { provider, instance } = getVmConfiguration();
    if (provider === 'native' || provider === 'auto') {
      const readiness = getHypermachine().getReadiness();
      if (readiness.ready) {
        const health = getHypermachine().getStatus();
        return { ready: health.state === 'running', backend: 'hypermachine', message: health.state === 'running'
          ? `Native guest is running with verified mounts and networking ${health.networkEnabled ? 'enabled for an approved operation' : 'disabled'}.`
          : health.error ?? 'Native runtime installed. Start and verify it in Settings → Virtual machines, or run a VM task to boot it.' };
      }
      if (provider === 'native') return { ...readiness, backend: 'hypermachine' };
    }
    if (provider === 'docker' || provider === 'auto') {
      if (probes.docker()) return { ready: true, backend: 'docker', message: 'Docker daemon is responding. Commands use network-isolated containers. Skill scripts require a verified native VM.' };
      if (provider === 'docker') return { ready: false, backend: 'docker', message: 'Docker is unavailable. Start Docker and check access to its daemon.' };
    }
    if (provider === 'lima' || provider === 'auto') {
      const ready = probes.lima();
      return { ready, backend: 'lima', message: ready
        ? `Lima ${instance}: Docker is responding inside the VM. Commands use isolated containers; skill scripts require a verified native VM.`
        : `Start Lima instance ${instance} with Docker installed. Check limactl and guest Docker access.` };
    }
    return { ready: false, backend: 'none', message: 'No execution provider is available.' };
  } catch (error) {
    return { ready: false, backend: 'none', message: `Invalid VM configuration: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** UI polling must not block Electron's main thread while a daemon is stopped. */
export async function refreshNativeVmStatus() {
  try {
    const { provider } = getVmConfiguration();
    if (provider === 'native' || (provider === 'auto' && getHypermachine().isAvailable())) {
      const status = nativeVmStatus();
      if (status.ready && !await getHypermachine().verifyHealth()) return { ...status, ready: false, message: 'The native guest is not responding. Stop and restart it in Settings → Virtual machines.' };
      return status;
    }
    const probe = async (executable: string, prefix: string[]) => {
      try {
        await promisify(execFile)(executable, [...prefix, 'info', '--format', '{{.ServerVersion}}'], { timeout: 1500 });
        return true;
      } catch { return false; }
    };
    const docker = provider !== 'lima' && await probe('docker', []);
    const transport = limaTransport();
    const lima = (provider === 'lima' || (provider === 'auto' && !docker)) && await probe(transport.executable, transport.prefix);
    return nativeVmStatus({ docker: () => docker, lima: () => lima });
  } catch { return nativeVmStatus(); }
}

export function detectNativeVmBackend(): NativeVmBackend {
  const status = nativeVmStatus();
  return status.ready ? status.backend : 'none';
}

/** Synchronous transports are container backed; native commands require the asynchronous bridge. */
export function runInNativeVm(command: string, opts: CommandRunOptions): CommandResult {
  const status = nativeVmStatus();
  if (status.ready && status.backend === 'docker') return { ...runInDocker(command, opts), tier: 'vm-docker' };
  if (status.ready && status.backend === 'lima') return runInLima(command, opts);
  return { exitCode: 1, stdout: '', stderr: status.backend === 'hypermachine' && status.ready
    ? 'Native execution requires the asynchronous VM bridge.' : status.message, tier: 'vm-unavailable' };
}
