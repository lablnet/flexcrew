import {
  NativeHypervisorDriver,
  VmConfig,
  VmExecOptions,
  VmExecResult,
  VmHealth,
} from '../../types/hypermachine.js';
import { MacVirtualizationDriver } from './MacVirtualizationDriver.js';
import { WindowsHcsDriver } from './WindowsHcsDriver.js';
import { LinuxKvmDriver } from './LinuxKvmDriver.js';

/**
 * Hypermachine Manager: Orchestrates lifecycle, auto-detection,
 * and command dispatch to OS-native hypervisors without external dependencies.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class HypermachineManager {
  private driver: NativeHypervisorDriver | null = null;
  private isInitialized = false;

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
    return this.driver !== null && this.driver.isSupported();
  }

  getBackendName(): string {
    return this.driver ? this.driver.backendName : 'none';
  }

  async ensureStarted(config?: Partial<VmConfig>): Promise<void> {
    if (!this.driver || !this.driver.isSupported()) {
      throw new Error(`No native hypervisor available on platform ${process.platform}`);
    }

    const health = this.driver.getHealth();
    if (health.state === 'running') return;

    const fullConfig: VmConfig = {
      cpuCount: config?.cpuCount ?? 2,
      memoryMb: config?.memoryMb ?? 2048,
      kernelPath: config?.kernelPath,
      initrdPath: config?.initrdPath,
      rootfsPath: config?.rootfsPath,
      sharedDirectories: config?.sharedDirectories ?? [],
      vsockPort: config?.vsockPort ?? 52,
    };

    await this.driver.start(fullConfig);
    this.isInitialized = true;
  }

  async run(options: VmExecOptions): Promise<VmExecResult> {
    if (!this.driver) {
      throw new Error('Native hypervisor is not initialized');
    }
    await this.ensureStarted();
    return this.driver.execute(options);
  }

  async stop(): Promise<void> {
    if (this.driver) {
      await this.driver.stop();
    }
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
}

let defaultInstance: HypermachineManager | null = null;

export function getHypermachine(): HypermachineManager {
  if (!defaultInstance) {
    defaultInstance = new HypermachineManager();
  }
  return defaultInstance;
}
