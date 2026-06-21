import * as path from 'node:path';
import type { PortableRuntime } from './PortableRuntimeStore.js';
import { nodeNativeProcessHost, type NativeProcessHost } from './NativeProcessHost.js';

export interface RuntimeProvisioner {
  assertSupported(): void;
  provision(runtime: PortableRuntime, signal?: AbortSignal): Promise<void>;
  remove(runtime: PortableRuntime): Promise<void>;
}

/** Windows distribution registration and teardown are separate from artifact storage. */
export class WslRuntimeProvisioner implements RuntimeProvisioner {
  constructor(private readonly host: Pick<NativeProcessHost, 'platform' | 'execute'> = nodeNativeProcessHost) {}

  assertSupported(): void { if (this.host.platform !== 'win32') throw new Error('WSL installation must run on Windows.'); }

  private assertOwned(distro: string): void {
    if (!/^FlexCrew-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(distro)) throw new Error('Refusing to manage an unowned WSL distribution.');
  }

  async provision(runtime: PortableRuntime, signal?: AbortSignal): Promise<void> {
    this.assertOwned(runtime.distro);
    this.assertSupported();
    await this.host.execute('wsl.exe', ['--import', runtime.distro, path.join(runtime.directory, 'distro'), path.join(runtime.directory, 'rootfs.tar'), '--version', '2'], { timeout: 180_000, signal });
    const response = await this.host.execute('wsl.exe', ['--distribution', runtime.distro, '--user', 'root', '--cd', '/', '--exec', '/usr/bin/python3', '/sbin/flexcrew-wsl.py', '--check'], { timeout: 30_000, signal });
    if (response.trim() !== 'flexcrew-wsl-v1') throw new Error('WSL runtime configuration verification failed.');
    await this.terminate(runtime.distro);
  }

  async terminate(distro: string): Promise<void> {
    this.assertOwned(distro);
    this.assertSupported();
    await this.host.execute('wsl.exe', ['--terminate', distro], { timeout: 15_000 });
  }

  async remove(runtime: PortableRuntime): Promise<void> {
    this.assertOwned(runtime.distro);
    this.assertSupported();
    await this.host.execute('wsl.exe', ['--unregister', runtime.distro], { timeout: 30_000 });
  }
}
