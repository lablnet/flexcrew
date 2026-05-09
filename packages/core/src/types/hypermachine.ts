/**
 * Core contract and types for the OS-native Hypervisor VM (Hypermachine).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */

export interface VmConfig {
  cpuCount: number;
  memoryMb: number;
  kernelPath?: string;
  initrdPath?: string;
  rootfsPath?: string;
  sharedDirectories: Array<{
    tag: string;
    hostPath: string;
    readOnly: boolean;
  }>;
  vsockPort: number;
}

export interface VmHealth {
  state: 'stopped' | 'starting' | 'running' | 'error';
  backend: 'virtualization.framework' | 'hcs' | 'kvm' | 'fallback';
  pid?: number;
  bootDurationMs?: number;
  memoryUsageMb?: number;
  error?: string;
}

export interface VmExecOptions {
  cmd: string;
  cwd?: string;
  env?: Record<string, string>;
  timeoutSec?: number;
}

export interface VmExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface NativeHypervisorDriver {
  readonly backendName: 'virtualization.framework' | 'hcs' | 'kvm';
  isSupported(): boolean;
  start(config: VmConfig): Promise<void>;
  stop(): Promise<void>;
  execute(options: VmExecOptions): Promise<VmExecResult>;
  getHealth(): VmHealth;
}
