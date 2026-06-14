import * as fs from 'fs';
import { spawn, ChildProcess } from 'child_process';
import {
  NativeHypervisorDriver,
  VmConfig,
  VmExecOptions,
  VmExecResult,
  VmHealth,
} from '../../types/hypermachine.js';

/**
 * Linux Native Driver using Kernel-based Virtual Machine (/dev/kvm).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class LinuxKvmDriver implements NativeHypervisorDriver {
  readonly backendName = 'kvm' as const;
  private process: ChildProcess | null = null;
  private state: VmHealth['state'] = 'stopped';
  private bootTime = 0;
  private lastError?: string;

  isSupported(): boolean {
    if (process.platform !== 'linux') return false;
    try {
      return fs.existsSync('/dev/kvm') && fs.constants.R_OK !== undefined;
    } catch {
      return false;
    }
  }

  getReadiness() {
    return { ready: false, message: 'KVM guest command transport is not implemented.', sharedDirectories: false };
  }

  async start(config: VmConfig): Promise<void> {
    if (!this.isSupported()) {
      throw new Error('/dev/kvm is not accessible on this Linux host');
    }
    const startMs = Date.now();
    this.state = 'starting';

    try {
      const candidatePaths = [
        getHostSetting('VM_KVM_RUNNER', 'HYPERMACHINE_KVM_RUNNER'),
        `${process.env.HOME || ''}/.flexcrew/vm/bin/kvm-runner`,
        `${process.cwd()}/native/hypermachine/linux/kvm-runner`,
        '/usr/local/bin/kvm-runner',
      ].filter(Boolean) as string[];

      const runnerBin = candidatePaths.find((p) => fs.existsSync(p));
      if (!runnerBin) throw new Error('Native KVM runner is unavailable; host execution is disabled.');
      if (runnerBin) {
        const args = [
          '--kernel', config.kernelPath || `${process.env.HOME}/.flexcrew/vm/images/vmlinux`,
          '--disk', config.rootfsPath || `${process.env.HOME}/.flexcrew/vm/images/rootfs.ext4`,
        ];
        this.process = spawn(runnerBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      }

      this.state = 'running';
      this.bootTime = Date.now() - startMs;
    } catch (err: any) {
      this.state = 'error';
      this.lastError = err.message;
      throw err;
    }
  }

  async stop(): Promise<void> {
    if (this.process) {
      this.process.kill('SIGTERM');
      this.process = null;
    }
    this.state = 'stopped';
  }

  async execute(_options: VmExecOptions): Promise<VmExecResult> {
    if (this.state !== 'running') {
      throw new Error('VM is not running');
    }
    // Until a guest RPC channel exists, never substitute host shell execution.
    throw new Error('KVM guest command transport is not implemented; host execution is disabled.');
  }

  getHealth(): VmHealth {
    return {
      state: this.state,
      backend: 'kvm',
      bootDurationMs: this.bootTime,
      error: this.lastError,
    };
  }
}
import { getHostSetting } from '../../config/env.js';
