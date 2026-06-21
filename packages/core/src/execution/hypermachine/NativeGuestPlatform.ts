import type { PortableRuntime } from './PortableRuntimeStore.js';
import type { VmConfig, VmExecOptions } from '../../types/hypermachine.js';
import { getHostSetting } from '../../config/env.js';
import { nodeNativeProcessHost, type NativeProcessHost } from './NativeProcessHost.js';
import { validateNativeShares } from './NativeSharePolicy.js';
import { linuxQemuArguments } from './QemuLaunch.js';
import { WslRuntimeProvisioner } from './WslRuntimeProvisioner.js';

export interface NativeGuestLaunch {
  binary: string;
  args: string[];
  mounts: NonNullable<VmExecOptions['mounts']>;
  /** May be retried after failure. Ownership is retained until this succeeds. */
  release?: () => Promise<void>;
}
export interface NativeGuestPlatform {
  readonly backendName: 'kvm' | 'hcs';
  readonly label: string;
  isSupported(): boolean;
  assertPrerequisites(): void;
  prepare(config: VmConfig, runtime: PortableRuntime, signal?: AbortSignal): Promise<NativeGuestLaunch>;
}

export class LinuxGuestPlatform implements NativeGuestPlatform {
  readonly backendName = 'kvm' as const;
  readonly label = 'KVM';
  constructor(private readonly host: NativeProcessHost = nodeNativeProcessHost,
    private readonly configuredBinary = () => getHostSetting('VM_KVM_RUNNER', 'HYPERMACHINE_KVM_RUNNER'),
    private readonly validateShares = validateNativeShares) {}
  isSupported(): boolean { return this.host.platform === 'linux' && ['x64', 'arm64'].includes(this.host.arch); }
  private binary(): string { return this.configuredBinary() || (this.host.arch === 'arm64' ? 'qemu-system-aarch64' : 'qemu-system-x86_64'); }
  assertPrerequisites(): void {
    if (!this.host.executableAvailable(this.binary())) throw new Error(`Install the native prerequisite: ${this.binary()}.`);
    this.host.requireKvmAccess();
  }
  async prepare(config: VmConfig, runtime: PortableRuntime, signal?: AbortSignal): Promise<NativeGuestLaunch> {
    this.validateShares(config.sharedDirectories);
    const binary = this.binary();
    const [accelerators, devices] = await Promise.all([this.host.execute(binary, ['-accel', 'help'], { signal }), this.host.execute(binary, ['-device', 'help'], { signal })]);
    if (!/\bkvm\b/.test(accelerators) || !devices.includes('virtio-9p-pci') || !devices.includes('virtserialport')) throw new Error('QEMU must include KVM, VirtIO serial and 9p filesystem support.');
    return { binary, args: linuxQemuArguments(config, runtime), mounts: config.sharedDirectories.map(share => ({ tag: share.tag, guestPath: share.guestPath!, readOnly: share.readOnly })) };
  }
}

export class WindowsGuestPlatform implements NativeGuestPlatform {
  readonly backendName = 'hcs' as const;
  readonly label = 'WSL2';
  constructor(private readonly host: NativeProcessHost = nodeNativeProcessHost,
    private readonly provisioner = new WslRuntimeProvisioner(host), private readonly validateShares = validateNativeShares) {}
  isSupported(): boolean { return this.host.platform === 'win32' && ['x64', 'arm64'].includes(this.host.arch); }
  assertPrerequisites(): void { if (!this.host.executableAvailable('wsl.exe')) throw new Error('Install the native prerequisite: wsl.exe.'); }
  async prepare(config: VmConfig, runtime: PortableRuntime, signal?: AbortSignal): Promise<NativeGuestLaunch> {
    this.validateShares(config.sharedDirectories);
    if (config.sharedDirectories.some(share => !/^[A-Za-z]:[\\/].+/.test(share.hostPath))) throw new Error('Windows native shares require local drive-letter directories; UNC exports are unsupported.');
    await this.host.execute('wsl.exe', ['--status'], { signal });
    return { binary: 'wsl.exe', args: ['--distribution', runtime.distro, '--user', 'root', '--cd', '/', '--exec',
      '/opt/flexcrew/bin/unshare', '--mount', '--pid', '--ipc', '--uts', '--fork', '--mount-proc', ...(config.network ? [] : ['--net']), '--',
      '/opt/flexcrew/bin/tini', '--', '/usr/bin/python3', '/sbin/flexcrew-wsl.py', '--network', config.network ? 'nat' : 'off'],
      mounts: config.sharedDirectories.map(share => ({ tag: share.tag, guestPath: share.guestPath!, readOnly: share.readOnly, source: share.hostPath })),
      release: () => this.provisioner.terminate(runtime.distro) };
  }
}
