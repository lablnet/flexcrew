/**
 * Core contract and types for the OS-native Hypervisor VM (Hypermachine).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */

export interface VmSharedDirectory {
  tag: string;
  hostPath: string;
  readOnly: boolean;
  /** Absolute POSIX path where the guest agent mounts this share. */
  guestPath?: string;
}

export interface VmDriverReadiness {
  ready: boolean;
  message: string;
  sharedDirectories: boolean;
}

export interface VmConfig {
  cpuCount: number;
  memoryMb: number;
  kernelPath?: string;
  initrdPath?: string;
  rootfsPath?: string;
  sharedDirectories: VmSharedDirectory[];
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
  mounts?: Array<{ tag: string; guestPath: string; readOnly: boolean }>;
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
  /** Runtime transport capability, separate from OS/hardware support. */
  getReadiness(): VmDriverReadiness;
  start(config: VmConfig): Promise<void>;
  stop(): Promise<void>;
  execute(options: VmExecOptions): Promise<VmExecResult>;
  getHealth(): VmHealth;
}
