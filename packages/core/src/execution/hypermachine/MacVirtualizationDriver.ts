import * as os from 'os';
import * as fs from 'fs';
import { spawn, ChildProcess } from 'child_process';
import { sendGuestCommand } from './GuestSocketClient.js';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import {
  NativeHypervisorDriver,
  VmConfig,
  VmExecOptions,
  VmExecResult,
  VmHealth,
} from '../../types/hypermachine.js';

/**
 * macOS Native Hypervisor driver using Apple's Virtualization.framework.
 * 
 * Interacts via Swift native runner or vz CLI controller over vsock.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class MacVirtualizationDriver implements NativeHypervisorDriver {
  readonly backendName = 'virtualization.framework' as const;
  private process: ChildProcess | null = null;
  private state: VmHealth['state'] = 'stopped';
  private bootTime = 0;
  private lastError?: string;
  private vsockSocketPath?: string;

  constructor(private readonly runnerPath?: string) {}

  private findRunner(): string | undefined {
    if (this.runnerPath) return fs.existsSync(this.runnerPath) ? this.runnerPath : undefined;
    return [
      getHostSetting('VM_VZ_RUNNER', 'HYPERMACHINE_VZ_RUNNER'),
      `${getFlexCrewHome()}/vm/bin/vz-runner`,
      `${process.cwd()}/native/hypermachine/mac/vz-runner`,
      `${process.cwd()}/apps/desktop/src/main/vm/hypermachine/mac/vz-runner`,
    ].find((candidate): candidate is string => !!candidate && fs.existsSync(candidate));
  }

  getReadiness() {
    const binary = this.findRunner();
    if (!this.isSupported() || !binary) return { ready: false, sharedDirectories: false, message: 'Install a native VM runner with guest command transport and workspace mount protocol v1.' };
    const manifest = `${binary}.capabilities.json`;
    if (!fs.existsSync(manifest)) return { ready: false, sharedDirectories: false, message: 'Native runner is missing its guest command/workspace mount capability descriptor.' };
    try {
      fs.accessSync(binary, fs.constants.X_OK);
      if (fs.statSync(manifest).size > 8192) throw new Error('Capability descriptor is too large.');
      const capabilities = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      const ready = capabilities.protocolVersion === 1 && capabilities.commandTransport === true && capabilities.sharedDirectories === true;
      return { ready, sharedDirectories: ready, message: ready ? 'Native command transport and workspace mounts available.' : 'Native runner lacks guest command/workspace mount protocol v1.' };
    } catch {
      return { ready: false, sharedDirectories: false, message: 'Native runner does not implement guest command/workspace mount protocol v1.' };
    }
  }

  isSupported(): boolean {
    if (process.platform !== 'darwin') return false;
    const release = os.release().split('.');
    const major = parseInt(release[0], 10);
    // macOS 12 Monterey (Darwin 21) or newer has native Virtualization.framework
    return major >= 21;
  }

  async start(config: VmConfig): Promise<void> {
    if (!this.isSupported()) {
      throw new Error('Apple Virtualization.framework requires macOS 12+ (Darwin 21+)');
    }
    const readiness = this.getReadiness();
    if (!readiness.ready) throw new Error(readiness.message);
    if (this.state === 'running') return;

    const startMs = Date.now();

    // Socket path for vsock relay communication
    const tempDir = os.tmpdir();
    this.vsockSocketPath = `${tempDir}/hypermachine-vz-${Date.now()}.sock`;

    const args = ['--cpus', String(config.cpuCount), '--memory-mb', String(config.memoryMb), '--socket', this.vsockSocketPath];
    if (config.kernelPath) args.push('--kernel', config.kernelPath);
    if (config.initrdPath) args.push('--initrd', config.initrdPath);
    if (config.rootfsPath) args.push('--disk', config.rootfsPath);
    for (const dir of config.sharedDirectories) {
      if (dir.hostPath.includes(':')) throw new Error('Native runner share paths cannot contain colons.');
      args.push('--share', `${dir.tag}:${dir.hostPath}:${dir.readOnly ? 'ro' : 'rw'}`);
    }
    const binary = this.findRunner();
    if (!binary) throw new Error('Native VM runner is unavailable; host execution is disabled.');
    this.state = 'starting';
    await new Promise<void>((resolve, reject) => {
      const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      this.process = child;
      let settled = false;
      let banner = '';
      let errors = '';
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        clearInterval(poll);
        if (error) {
          this.state = 'error';
          this.lastError = error.message;
          child.kill('SIGTERM');
          reject(error);
        } else {
          this.state = 'running';
          this.bootTime = Date.now() - startMs;
          this.lastError = undefined;
          resolve();
        }
      };
      const timeout = setTimeout(() => finish(new Error(`Native VM guest transport did not become ready. ${errors}`)), 30_000);
      const poll = setInterval(() => {
        if (banner.includes('HYPERMACHINE_VM_READY') && this.vsockSocketPath && fs.existsSync(this.vsockSocketPath)) finish();
      }, 50);
      child.stdout.on('data', data => { banner = (banner + data.toString()).slice(-8192); });
      child.stderr.on('data', data => { errors = (errors + data.toString()).slice(-8192); });
      child.on('error', error => finish(error));
      child.on('exit', code => {
        if (!settled) finish(new Error(`Native VM runner exited before transport readiness (${code}). ${errors}`));
        if (this.process === child) this.process = null;
        if (this.state !== 'error') this.state = 'stopped';
      });
    });
  }

  async stop(): Promise<void> {
    if (this.process) {
      this.process.kill('SIGTERM');
      this.process = null;
    }
    if (this.vsockSocketPath && fs.existsSync(this.vsockSocketPath)) {
      try { fs.unlinkSync(this.vsockSocketPath); } catch {}
    }
    this.state = 'stopped';
  }

  async execute(options: VmExecOptions): Promise<VmExecResult> {
    if (this.state !== 'running') {
      throw new Error('VM is not running');
    }

    if (!this.vsockSocketPath || !fs.existsSync(this.vsockSocketPath)) {
      return { exitCode: 1, stdout: '', stderr: 'VM guest transport is unavailable; host execution is disabled.', durationMs: 0 };
    }
    return sendGuestCommand(this.vsockSocketPath, options);
  }

  getHealth(): VmHealth {
    return {
      state: this.state,
      backend: 'virtualization.framework',
      pid: this.process?.pid,
      bootDurationMs: this.bootTime,
      error: this.lastError,
    };
  }
}
import { getHostSetting } from '../../config/env.js';
