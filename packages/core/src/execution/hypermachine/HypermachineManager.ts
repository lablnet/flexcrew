import { AsyncLocalStorage } from 'node:async_hooks';
import { privacyConfiguration } from '../../services/privacy/runtime.js';
import { withPrivateNativeRuntime } from '../../services/privacy/nodeBoundary.js';
import { privateSettingsRoots } from '../../services/privacy/settingsProtection.js';
import { getProtectedSkillRoots } from '../../services/skills/SkillProtection.js';
import {
  NativeHypervisorDriver,
  VmConfig,
  VmExecOptions,
  VmExecResult,
  VmHealth,
  VmDriverReadiness,
} from '../../types/hypermachine.js';
import { MacVirtualizationDriver } from './MacVirtualizationDriver.js';
import { WindowsHcsDriver } from './WindowsHcsDriver.js';
import { LinuxKvmDriver } from './LinuxKvmDriver.js';
import { protectedShareMasks } from './WorkspaceMounts.js';

/**
 * Hypermachine Manager: Orchestrates lifecycle, auto-detection,
 * and command dispatch to OS-native hypervisors without external dependencies.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class HypermachineManager {
  private driver: NativeHypervisorDriver | null = null;
  private configuration?: VmConfig;
  private queue: Promise<void> = Promise.resolve();
  private readonly lease = new AsyncLocalStorage<symbol>();
  private activeLease?: symbol;

  constructor(customDriver?: NativeHypervisorDriver) {
    if (customDriver) {
      this.driver = customDriver;
    } else {
      this.driver = this.detectNativeDriver();
    }
  }

  /**
   * Detect the platform's native hypervisor API.
   */
  private detectNativeDriver(): NativeHypervisorDriver | null {
    if (process.platform === 'darwin') {
      const mac = new MacVirtualizationDriver();
      if (mac.isSupported()) return mac;
    } else if (process.platform === 'win32') {
      const win = new WindowsHcsDriver();
      if (win.isSupported()) return win;
    } else if (process.platform === 'linux') {
      const linux = new LinuxKvmDriver();
      if (linux.isSupported()) return linux;
    }
    return null;
  }

  isAvailable(): boolean {
    return this.getReadiness().ready;
  }

  getReadiness(): VmDriverReadiness {
    try {
      if (!this.driver?.isSupported()) return { ready: false, message: 'No supported native hypervisor transport.', sharedDirectories: false };
      return this.driver.getReadiness?.() ?? { ready: false, message: 'Native driver has no command transport readiness contract.', sharedDirectories: false };
    } catch (error) {
      return { ready: false, sharedDirectories: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  getBackendName(): string {
    return this.driver ? this.driver.backendName : 'none';
  }

  async ensureStarted(config?: Partial<VmConfig>): Promise<void> {
    await this.withConfiguration(config, async () => {});
  }

  /** Serialize mounts and commands; commands inside the same lease do not deadlock. */
  async withConfiguration<T>(config: Partial<VmConfig> | undefined, action: () => Promise<T>, options: { releaseAfter?: boolean } = {}): Promise<T> {
    return this.withLease(async () => {
      try {
        await this.startConfigured(config);
        return await action();
      } finally {
        if (options.releaseAfter) await this.stop();
      }
    });
  }

  private async withLease<T>(execute: () => Promise<T>): Promise<T> {
    if (this.activeLease && this.lease.getStore() === this.activeLease) return execute();
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    const token = Symbol('vm-lease');
    this.activeLease = token;
    try { return await this.lease.run(token, execute); }
    finally { this.activeLease = undefined; release(); }
  }

  private async startConfigured(config?: Partial<VmConfig>): Promise<void> {
    if (!this.driver || !this.isAvailable()) throw new Error(`No native hypervisor available: ${this.getReadiness().message}`);
    if (config?.sharedDirectories?.length && !this.getReadiness().sharedDirectories) throw new Error('Native transport does not support workspace sharing.');

    const health = this.driver.getHealth();
    const privacy = privacyConfiguration();
    if (config?.network && privacy.privateMode && !privacy.privateShellInternet) throw new Error('Private mode blocks VM internet. Enable shell internet in Settings → Privacy to allow it.');
    if (health.state === 'running' && !config && !(privacy.privateMode && health.networkEnabled && !privacy.privateShellInternet)) return;

    const fullConfig: VmConfig = {
      network: config?.network ?? false,
      cpuCount: config?.cpuCount ?? this.configuration?.cpuCount ?? 2,
      memoryMb: config?.memoryMb ?? this.configuration?.memoryMb ?? 2048,
      kernelPath: config?.kernelPath ?? this.configuration?.kernelPath,
      initrdPath: config?.initrdPath ?? this.configuration?.initrdPath,
      rootfsPath: config?.rootfsPath ?? this.configuration?.rootfsPath,
      sharedDirectories: config?.sharedDirectories ?? this.configuration?.sharedDirectories ?? [],
      vsockPort: config?.vsockPort ?? this.configuration?.vsockPort ?? 52,
    };

    if (health.state === 'running' && JSON.stringify(this.configuration) === JSON.stringify(fullConfig)) return;
    if (health.state === 'running') await this.driver.stop();
    await withPrivateNativeRuntime(fullConfig.network === true, () => this.driver!.start(fullConfig));
    this.configuration = fullConfig;
  }

  async run(options: VmExecOptions): Promise<VmExecResult> {
    if (!this.driver) {
      throw new Error('Native hypervisor is not initialized');
    }
    const requestedNetwork = options.network === true;
    if (requestedNetwork && privacyConfiguration().privateMode && !privacyConfiguration().privateShellInternet) throw new Error('Private mode blocks VM internet.');
    if (requestedNetwork && !this.getReadiness().internet) throw new Error('This native adapter does not support approved internet access. Install an internet-capable runtime.');
    return this.withLease(async () => {
      const configuration = this.configuration;
      try {
        await this.startConfigured({ ...configuration, network: requestedNetwork });
        return await this.driver!.execute({
          ...options,
          maskPaths: [...new Set([...(options.maskPaths ?? []), ...protectedShareMasks(this.configuration?.sharedDirectories ?? [],
            [...getProtectedSkillRoots(), ...(privacyConfiguration().privateMode ? privateSettingsRoots() : [])])])],
          mounts: this.configuration?.sharedDirectories.flatMap(share => share.guestPath
            ? [{ tag: share.tag, guestPath: share.guestPath, readOnly: share.readOnly }] : []) ?? [],
        });
      } finally {
        // Never leave an internet-enabled guest available to a later offline operation.
        if (requestedNetwork) {
          await this.stop();
          this.configuration = configuration ? { ...configuration, network: false } : undefined;
        }
      }
    });
  }

  async stop(): Promise<void> {
    await this.withLease(async () => {
      await this.driver?.stop();
      this.configuration = undefined;
    });
  }

  getStatus(): VmHealth {
    if (!this.driver) {
      return {
        state: 'stopped',
        backend: 'fallback',
        error: 'No supported native hypervisor',
      };
    }
    return this.driver.getHealth();
  }

  /** Cancellation must not queue behind the command's own lease. */
  cancelCommands(): void { this.driver?.cancelCommands?.(); }
  async verifyHealth(): Promise<boolean> {
    // An active lease already owns liveness through startup/execution deadlines. Polling must
    // not insert RPCs between its mount changes or build an unbounded queue behind a long command.
    if (this.activeLease && this.lease.getStore() !== this.activeLease) return this.getStatus().state === 'running';
    return this.withLease(() => this.driver?.verifyHealth ? this.driver.verifyHealth() : Promise.resolve(this.getStatus().state === 'running'));
  }
}

let defaultInstance: HypermachineManager | null = null;

export function getHypermachine(): HypermachineManager {
  if (!defaultInstance) {
    defaultInstance = new HypermachineManager();
  }
  return defaultInstance;
}
