import { NativeRuntimeInstaller } from './NativeRuntimeInstaller.js';
import { PortableRuntimeInstaller } from './PortableRuntimeInstaller.js';

export interface NativeInstallProgress { phase: string; downloaded: number; total: number }

export interface RuntimeInstallOptions {
  baseUrl?: string;
  localDirectory?: string;
  onProgress?: (progress: NativeInstallProgress) => void;
  signal?: AbortSignal;
}

/** Platform-neutral contract: stage, verify and atomically activate a runtime, returning its version. */
export interface RuntimeInstaller {
  install(options?: RuntimeInstallOptions): Promise<string>;
}

/** Linux and Windows currently install only explicitly selected local builds (no published, signed downloads yet). */
export class LocalPortableInstaller implements RuntimeInstaller {
  constructor(private readonly installer: Pick<PortableRuntimeInstaller, 'install'> = new PortableRuntimeInstaller()) {}

  async install(options: RuntimeInstallOptions = {}): Promise<string> {
    if (!options.localDirectory) throw new Error('Signed Linux/Windows runtime downloads are not published yet. Build a platform package and choose Install local build.');
    options.signal?.throwIfAborted();
    options.onProgress?.({ phase: 'Verifying and installing the local native runtime', downloaded: 0, total: 0 });
    const version = await this.installer.install(options.localDirectory, options.signal);
    options.onProgress?.({ phase: 'Installed; ready for guest verification', downloaded: 0, total: 0 });
    return version;
  }
}

/** The single place that maps a host platform to its installer. */
export function createRuntimeInstaller(platform: NodeJS.Platform = process.platform): RuntimeInstaller {
  return platform === 'linux' || platform === 'win32' ? new LocalPortableInstaller() : new NativeRuntimeInstaller();
}
