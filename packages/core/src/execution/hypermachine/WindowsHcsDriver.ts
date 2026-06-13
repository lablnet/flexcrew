import { execFileSync } from 'child_process';
import {
  NativeHypervisorDriver,
  VmConfig,
  VmExecOptions,
  VmExecResult,
  VmHealth,
} from '../../types/hypermachine.js';

/**
 * Windows Native Driver using Host Compute System (HCS) / native Windows Hypervisor platform.
 * 
 * Invokes native wsl.exe distroless micro-instance or HCS ComputeCore without Docker.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class WindowsHcsDriver implements NativeHypervisorDriver {
  readonly backendName = 'hcs' as const;
  private state: VmHealth['state'] = 'stopped';
  private bootTime = 0;
  private lastError?: string;
  private distroName = 'FlexCrewVM';

  isSupported(): boolean {
    if (process.platform !== 'win32') return false;
    try {
      execFileSync('wsl.exe', ['-l', '-q'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
      return true;
    } catch {
      return false;
    }
  }

  getReadiness() {
    if (!this.isSupported()) return { ready: false, sharedDirectories: false, message: 'WSL2 is unavailable.' };
    try {
      execFileSync('wsl.exe', ['-d', this.distroName, '--', 'sh', '-c', 'true'], { timeout: 3000, stdio: 'ignore' });
      return { ready: true, sharedDirectories: false, message: 'WSL command transport available; explicit skill workspace mounts are unsupported.' };
    } catch {
      return { ready: false, sharedDirectories: false, message: `Install the ${this.distroName} WSL2 distribution.` };
    }
  }

  async start(config: VmConfig): Promise<void> {
    if (!this.isSupported()) {
      throw new Error('Native Windows Hypervisor (HCS/WSL2) is not available');
    }
    const startMs = Date.now();
    this.state = 'starting';

    try {
      // If rootfs package exists and distro not imported, import distroless micro-rootfs
      if (config.rootfsPath) {
        try {
          execFileSync('wsl.exe', ['--import', this.distroName, 'C:\\ProgramData\\FlexCrew\\vm', config.rootfsPath, '--version', '2'], { stdio: 'ignore' });
        } catch {
          // If already exists, continue
        }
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
    try {
      execFileSync('wsl.exe', ['--terminate', this.distroName], { stdio: 'ignore' });
    } catch {}
    this.state = 'stopped';
  }

  async execute(options: VmExecOptions): Promise<VmExecResult> {
    if (this.state !== 'running') {
      throw new Error('VM is not running');
    }

    const start = Date.now();
    try {
      const stdout = execFileSync('wsl.exe', ['-d', this.distroName, '--cd', options.cwd ?? '/', '--', 'sh', '-c', options.cmd], {
        encoding: 'utf-8', timeout: (options.timeoutSec ?? 60) * 1000,
        env: { ...process.env, ...(options.env ?? {}) },
      });

      return {
        exitCode: 0,
        stdout,
        stderr: '',
        durationMs: Date.now() - start,
      };
    } catch (err: any) {
      return {
        exitCode: err.status ?? 1,
        stdout: err.stdout ?? '',
        stderr: err.stderr ?? err.message,
        durationMs: Date.now() - start,
      };
    }
  }

  getHealth(): VmHealth {
    return {
      state: this.state,
      backend: 'hcs',
      bootDurationMs: this.bootTime,
      error: this.lastError,
    };
  }
}
