import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { GuestProcessTransport } from './GuestProcessTransport.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { nodeNativeProcessHost, type NativeProcessHost } from './NativeProcessHost.js';
import type { NativeGuestLaunch, NativeGuestPlatform } from './NativeGuestPlatform.js';
import type { PortableRuntimeStore } from './PortableRuntimeStore.js';
import type { NativeHypervisorDriver, VmConfig, VmExecOptions, VmExecResult, VmHealth } from '../../types/hypermachine.js';

const MIN_CPUS = 1;
const MAX_CPUS = 8;
const MIN_MEMORY_MB = 512;
const MAX_MEMORY_MB = 16384;

/** Reject out-of-range or fractional resources with a message naming the offending field. */
function assertResourceLimits(config: Pick<VmConfig, 'cpuCount' | 'memoryMb'>): void {
  const withinRange = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
  if (!withinRange(config.cpuCount, MIN_CPUS, MAX_CPUS)) throw new Error(`Invalid native VM resource limits: cpuCount must be an integer from ${MIN_CPUS} to ${MAX_CPUS}.`);
  if (!withinRange(config.memoryMb, MIN_MEMORY_MB, MAX_MEMORY_MB)) throw new Error(`Invalid native VM resource limits: memoryMb must be an integer from ${MIN_MEMORY_MB} to ${MAX_MEMORY_MB}.`);
}

type GuestTransport = Pick<GuestProcessTransport, 'connected' | 'busy' | 'request' | 'close'>;
export interface ManagedGuestDependencies {
  host: Pick<NativeProcessHost, 'now' | 'spawn' | 'stop'>;
  createTransport: (child: ChildProcessWithoutNullStreams, onFailure: (message: string) => void) => GuestTransport;
  getSignal: () => AbortSignal | undefined;
}

/** Lifecycle only: platform launch policy, OS processes, artifact storage and RPC are collaborators. */
export class ManagedGuestDriver implements NativeHypervisorDriver {
  readonly backendName: 'kvm' | 'hcs';
  private child?: ChildProcessWithoutNullStreams;
  private transport?: GuestTransport;
  private launch?: NativeGuestLaunch;
  private state: VmHealth['state'] = 'stopped';
  private error?: string;
  private bootTime = 0;
  private network = false;
  private bootConfigKey = '';
  private mounts: NonNullable<VmExecOptions['mounts']> = [];
  private readonly controllers = new Set<AbortController>();
  private childStop?: Promise<void>;
  private release?: Promise<void>;
  private stopping?: Promise<void>;
  private readonly dependencies: ManagedGuestDependencies;

  constructor(private readonly platform: NativeGuestPlatform, private readonly store: Pick<PortableRuntimeStore, 'read' | 'verify'>,
    dependencies: Partial<ManagedGuestDependencies> = {}) {
    this.backendName = platform.backendName;
    this.dependencies = {
      host: dependencies.host ?? nodeNativeProcessHost,
      createTransport: dependencies.createTransport ?? ((child, onFailure) => new GuestProcessTransport(child, onFailure)),
      getSignal: dependencies.getSignal ?? currentToolSignal,
    };
  }

  /** Identity of everything fixed at boot time, used to decide whether a running guest may be reused. */
  private static bootConfigKey(config: VmConfig): string {
    const shares = [...config.sharedDirectories].map(share => [share.tag, share.hostPath, share.guestPath, share.readOnly]).sort();
    return JSON.stringify([config.cpuCount, config.memoryMb, config.network === true, shares]);
  }

  isSupported(): boolean { return this.platform.isSupported(); }
  getReadiness() {
    try {
      if (!this.isSupported()) throw new Error(`This native adapter requires a compatible ${this.platform.label} host.`);
      if (!this.store.read()) throw new Error('Install a native local build for this platform in Settings → Virtual machines.');
      this.platform.assertPrerequisites();
      return { ready: true, sharedDirectories: true, internet: true, guestIsolation: 'v1' as const,
        message: `Native ${this.platform.label} runtime installed; guest readiness is verified at startup.` };
    } catch (error) { return { ready: false, sharedDirectories: false, message: error instanceof Error ? error.message : String(error) }; }
  }

  async start(config: VmConfig): Promise<void> {
    const signal = this.dependencies.getSignal();
    signal?.throwIfAborted();
    // A running guest can only be reused for the exact boot configuration it was started with;
    // different resources, network mode or shares require a fresh boot.
    if (this.state === 'running' && this.bootConfigKey === ManagedGuestDriver.bootConfigKey(config)) return;
    if (this.child || this.launch || this.stopping) await this.stop();
    const readiness = this.getReadiness();
    if (!readiness.ready) throw new Error(readiness.message);
    assertResourceLimits(config);
    const runtime = this.store.read()!;
    await this.store.verify(runtime);
    const launch = await this.platform.prepare(config, runtime, signal);
    signal?.throwIfAborted();
    this.launch = launch;
    this.bootConfigKey = ManagedGuestDriver.bootConfigKey(config);
    this.mounts = launch.mounts;
    this.state = 'starting';
    this.error = undefined;
    this.network = config.network === true;
    const started = this.dependencies.host.now();
    try {
      const child = this.dependencies.host.spawn(launch.binary, launch.args);
      this.child = child;
      const transport = this.dependencies.createTransport(child, message => {
        if (this.child !== child) return;
        this.error = message;
        this.state = 'error';
        // Revoke resources promptly even for a direct driver caller without a manager lease.
        // Keep their handles until an explicit stop confirms that every cleanup completed.
        void this.stopChild(child).catch(() => {});
        void this.releaseLaunch(launch).catch(() => {});
      });
      this.transport = transport;
      const result = await transport.request({ op: 'bootstrap', cmd: '', mounts: this.mounts, network: this.network, timeoutSec: 60, signal });
      if (result.exitCode !== 0 || !transport.connected) throw new Error(`Native guest bootstrap failed: ${result.stderr}`);
      this.state = 'running';
      this.bootTime = this.dependencies.host.now() - started;
    } catch (error) {
      try { await this.stop(); }
      catch (cleanupError) {
        this.state = 'error';
        throw new AggregateError([error, cleanupError], 'Native startup failed and cleanup needs to be retried.');
      }
      this.state = 'error';
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  private stopChild(child: ChildProcessWithoutNullStreams): Promise<void> {
    if (!this.childStop) {
      const operation = Promise.resolve().then(() => this.dependencies.host.stop(child));
      this.childStop = operation;
      void operation.catch(() => { if (this.childStop === operation) this.childStop = undefined; });
    }
    return this.childStop;
  }

  private releaseLaunch(launch: NativeGuestLaunch): Promise<void> {
    if (!this.release) {
      const operation = Promise.resolve().then(() => launch.release?.());
      this.release = operation;
      void operation.catch(() => { if (this.release === operation) this.release = undefined; });
    }
    return this.release;
  }

  /** Concurrent stops share work; a failed resource retains both its identity and retry path. */
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    const operation = this.stopResources();
    this.stopping = operation;
    void operation.then(() => { if (this.stopping === operation) this.stopping = undefined; }, () => { if (this.stopping === operation) this.stopping = undefined; });
    return operation;
  }

  private async stopResources(): Promise<void> {
    this.transport?.close();
    this.cancelCommands();
    const results = await Promise.allSettled([
      this.child ? this.stopChild(this.child) : Promise.resolve(),
      this.launch ? this.releaseLaunch(this.launch) : Promise.resolve(),
    ]);
    const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason] : []);
    if (failures.length) {
      this.state = 'error';
      this.error = `Native cleanup failed; retry Stop. ${failures.map(String).join(' ')}`;
      throw new AggregateError(failures, this.error);
    }
    // Successful resources keep their resolved cleanup promises while a peer resource retries.
    // Only all-success releases ownership; otherwise a later start must retry cleanup first.
    this.child = undefined;
    this.launch = undefined;
    this.childStop = undefined;
    this.release = undefined;
    this.transport = undefined;
    this.mounts = [];
    this.network = false;
    this.bootConfigKey = '';
    this.state = 'stopped';
    this.error = undefined;
  }

  async execute(options: VmExecOptions): Promise<VmExecResult> {
    if (this.state !== 'running' || !this.transport?.connected) throw new Error('Native guest transport is unavailable; host execution is disabled.');
    const controller = new AbortController();
    this.controllers.add(controller);
    try { return await this.transport.request({ ...options, mounts: this.mounts, signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal }); }
    finally { this.controllers.delete(controller); }
  }
  cancelCommands(): void { for (const controller of this.controllers) controller.abort(); }
  async verifyHealth(): Promise<boolean> {
    if (!this.transport?.connected || this.state !== 'running') return false;
    if (this.transport.busy) return true;
    return (await this.transport.request({ op: 'health', cmd: '', mounts: this.mounts, network: this.network, timeoutSec: 3 })).exitCode === 0;
  }
  getHealth(): VmHealth { return { state: this.state, backend: this.backendName, error: this.error, networkEnabled: this.network, pid: this.child?.pid, bootDurationMs: this.bootTime }; }
}
