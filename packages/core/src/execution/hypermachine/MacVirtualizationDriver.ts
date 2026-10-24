import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { sendGuestCommand } from './GuestSocketClient.js';
import { NativeRuntimeStore, verifyRuntimeFiles } from './NativeRuntimeStore.js';
import { hypervisorEnvironment, resolveExecutable } from './NativeProcessHost.js';
import { getHostSetting } from '../../config/env.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import type { NativeHypervisorDriver, VmConfig, VmExecOptions, VmExecResult, VmHealth } from '../../types/hypermachine.js';

/** Signed launcher + verified diskless Linux image. Only a successful guest handshake marks a boot ready. */
export class MacVirtualizationDriver implements NativeHypervisorDriver {
  readonly backendName = 'virtualization.framework' as const;
  private process: ChildProcess | null = null;
  private state: VmHealth['state'] = 'stopped';
  private bootTime = 0;
  private networkEnabled = false;
  private lastError?: string;
  private vsockSocketPath?: string;
  private bootDirectory?: string;
  private mounts: NonNullable<VmExecOptions['mounts']> = [];
  private readonly activeCommands = new Set<AbortController>();
  private cancelStartup?: () => void;

  constructor(private readonly runnerPath?: string, private readonly store = new NativeRuntimeStore()) {}

  getReadiness() {
    try {
      if (!this.isSupported()) return { ready: false, sharedDirectories: false, message: 'The native runtime currently requires an Apple Silicon Mac with macOS 12 or newer.' };
      const runtime = this.store.read();
      if (!runtime) return { ready: false, sharedDirectories: false, message: 'Native runtime is not installed. Open Settings → Virtual machines and install the native runtime.' };
      const binary = this.runnerPath || getHostSetting('VM_VZ_RUNNER', 'HYPERMACHINE_VZ_RUNNER') || runtime.runner;
      fs.accessSync(binary, fs.constants.X_OK);
      const descriptor = `${binary}.capabilities.json`;
      if (fs.statSync(descriptor).size > 8192) throw new Error('Native runner descriptor is too large.');
      const capabilities = JSON.parse(fs.readFileSync(descriptor, 'utf8'));
      const ready = capabilities.protocolVersion === 1 && capabilities.commandTransport === true && capabilities.sharedDirectories === true && capabilities.launchProtocol === 'json-v1' && capabilities.network === false;
      return { ready, sharedDirectories: ready, internet: ready && capabilities.networkModes?.includes('nat') === true, networkDisabled: ready, guestIsolation: ready ? 'v1' as const : undefined, message: ready ? 'Native runtime installed. Guest readiness is verified on startup.' : 'Rebuild the native runner with isolated guest protocol v1 and JSON launch configuration.' };
    } catch (error) {
      return { ready: false, sharedDirectories: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  isSupported(): boolean { return process.platform === 'darwin' && process.arch === 'arm64' && Number(os.release().split('.')[0]) >= 21; }

  async start(config: VmConfig): Promise<void> {
    const signal = currentToolSignal();
    signal?.throwIfAborted();
    if (this.state === 'running') return;
    const readiness = this.getReadiness();
    if (!readiness.ready) throw new Error(readiness.message);
    if (config.network && !readiness.internet) throw new Error('Rebuild and reinstall the native runtime to enable approved internet access.');
    const runtime = this.store.read()!;
    await verifyRuntimeFiles(runtime);
    signal?.throwIfAborted();
    if (this.bootDirectory) await this.stop();
    const binary = this.runnerPath || getHostSetting('VM_VZ_RUNNER', 'HYPERMACHINE_VZ_RUNNER') || runtime.runner;
    for (const share of config.sharedDirectories) {
      const canonical = fs.realpathSync(share.hostPath);
      const home = fs.realpathSync(os.homedir());
      if (canonical === path.parse(canonical).root || canonical === home || home.startsWith(`${canonical}${path.sep}`) || path.dirname(canonical) === '/Users' || !fs.statSync(canonical).isDirectory() || !share.guestPath) throw new Error('Native shares must name specific directories and explicit guest paths; sharing the host root or home is prohibited.');
    }
    this.mounts = config.sharedDirectories.map(share => ({ tag: share.tag, guestPath: share.guestPath!, readOnly: share.readOnly }));
    this.bootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-vz-'));
    fs.chmodSync(this.bootDirectory, 0o700);
    this.vsockSocketPath = path.join(this.bootDirectory, 's');
    const configuration = path.join(this.bootDirectory, 'config.json');
    fs.writeFileSync(configuration, JSON.stringify({ network: config.network === true, cpuCount: config.cpuCount, memoryMb: config.memoryMb, kernelPath: runtime.kernel, initrdPath: runtime.initrd, socketPath: this.vsockSocketPath, vsockPort: config.vsockPort, sharedDirectories: config.sharedDirectories }), { mode: 0o600 });
    this.state = 'starting';
    const started = Date.now();
    try {
      await new Promise<void>((resolve, reject) => {
        const resolvedBinary = resolveExecutable(binary) ?? binary;
        const child = spawn(resolvedBinary, ['--config', configuration], { stdio: ['ignore', 'pipe', 'pipe'], env: hypervisorEnvironment() });
        this.process = child;
        let settled = false;
        let probing = false;
        let errors = '';
        let probeError = '';
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true; clearTimeout(deadline); clearInterval(poll);
          this.cancelStartup = undefined;
          signal?.removeEventListener('abort', abort);
          if (error) reject(error); else resolve();
        };
        const deadline = setTimeout(() => finish(new Error(`Guest did not complete boot and mount verification. ${probeError} ${errors}`)), 60_000);
        const abort = () => finish(new Error('Native VM startup cancelled.'));
        this.cancelStartup = abort;
        const poll = setInterval(() => {
          if (settled || probing || !this.vsockSocketPath || !fs.existsSync(this.vsockSocketPath)) return;
          probing = true;
          void sendGuestCommand(this.vsockSocketPath, { op: 'bootstrap', cmd: '', mounts: this.mounts, network: readiness.internet ? config.network === true : undefined, timeoutSec: 3 }).then(result => {
            if (result.exitCode === 0) finish();
            else probeError = result.stderr;
          }).catch(error => { probeError = String(error); }).finally(() => { probing = false; });
        }, 250);
        // Drain pipes: guests must never block because a serial output pipe filled up.
        child.stdout.on('data', () => {});
        child.stderr.on('data', data => { errors = (errors + data.toString()).slice(-8192); });
        child.on('error', finish);
        child.on('exit', code => {
          if (!settled) finish(new Error(`Native runner exited before readiness (${code}). ${errors}`));
          if (this.process === child) { this.process = null; if (this.state !== 'error') this.state = 'stopped'; }
        });
        if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
      });
      if (!this.process || this.process.exitCode !== null || this.process.signalCode !== null) throw new Error('Native runner stopped immediately after guest verification.');
      this.networkEnabled = config.network === true;
      this.state = 'running'; this.bootTime = Date.now() - started; this.lastError = undefined;
    } catch (error) {
      await this.stop();
      this.state = 'error'; this.lastError = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.cancelCommands();
    const child = this.process;
    if (child && child.exitCode === null && child.signalCode === null) {
      await new Promise<void>(resolve => {
        const force = setTimeout(() => child.kill('SIGKILL'), 3500);
        const deadline = setTimeout(resolve, 5000);
        child.once('exit', () => { clearTimeout(force); clearTimeout(deadline); resolve(); });
        child.kill('SIGTERM');
      });
    }
    this.process = null;
    if (this.bootDirectory) fs.rmSync(this.bootDirectory, { recursive: true, force: true });
    this.bootDirectory = undefined; this.vsockSocketPath = undefined; this.mounts = []; this.networkEnabled = false; this.state = 'stopped';
  }

  async execute(options: VmExecOptions): Promise<VmExecResult> {
    if (this.state !== 'running') throw new Error('VM is not running');
    if (!this.vsockSocketPath || !fs.existsSync(this.vsockSocketPath)) return { exitCode: 1, stdout: '', stderr: 'VM guest transport is unavailable; host execution is disabled.', durationMs: 0 };
    const controller = new AbortController();
    this.activeCommands.add(controller);
    try {
      return await sendGuestCommand(this.vsockSocketPath, { ...options, mounts: this.mounts, signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal });
    } finally { this.activeCommands.delete(controller); }
  }

  getHealth(): VmHealth { return { state: this.state, backend: this.backendName, networkEnabled: this.networkEnabled, pid: this.process?.pid, bootDurationMs: this.bootTime, error: this.lastError }; }
  cancelCommands(): void { this.cancelStartup?.(); for (const command of this.activeCommands) command.abort(); }
  async verifyHealth(): Promise<boolean> {
    if (this.state !== 'running' || !this.vsockSocketPath) return false;
    return (await sendGuestCommand(this.vsockSocketPath, { op: 'health', cmd: '', mounts: this.mounts, network: this.getReadiness().internet ? this.networkEnabled : undefined, timeoutSec: 2 })).exitCode === 0;
  }
}
