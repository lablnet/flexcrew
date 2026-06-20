import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { PortableRuntimeStore, portableManifestSchema, type PortableManifest } from './PortableRuntimeStore.js';
import { WslRuntimeProvisioner, type RuntimeProvisioner } from './WslRuntimeProvisioner.js';
import { acquireInstallLock, pruneVersions } from './InstallLock.js';

type InstallFileSystem = Pick<typeof fs.promises, 'mkdir' | 'lstat' | 'readFile' | 'writeFile' | 'copyFile' | 'rename' | 'rm'>;

/** Local package staging and atomic activation, with platform provisioning explicitly injected. */
export class PortableRuntimeInstaller {
  constructor(private readonly store: Pick<PortableRuntimeStore, 'root' | 'platform' | 'arch' | 'verify'> = new PortableRuntimeStore(),
    private readonly provisioner: RuntimeProvisioner | undefined = store.platform === 'win32' ? new WslRuntimeProvisioner() : undefined,
    private readonly io: InstallFileSystem = fs.promises) {}

  async install(localDirectory: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    await this.io.mkdir(this.store.root, { recursive: true, mode: 0o700 });
    const releaseLock = await acquireInstallLock(this.store.root, 'A native installation is already running.');
    const id = randomUUID();
    const directory = path.join(this.store.root, 'versions', id);
    const pointer = path.join(this.store.root, `${id}.json`);
    let published = false; let imported = false;
    let installError: unknown;
    let stagedManifest: PortableManifest | undefined;
    try {
      await this.io.mkdir(directory, { recursive: true, mode: 0o700 });
      const source = path.join(localDirectory, 'runtime-manifest.json');
      const stat = await this.io.lstat(source);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16384) throw new Error('Invalid local runtime manifest.');
      const bytes = await this.io.readFile(source);
      const manifest = portableManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
      stagedManifest = manifest;
      if (manifest.platform !== this.store.platform || manifest.arch !== this.store.arch) throw new Error('Build a native package for this platform/architecture.');
      await this.io.writeFile(path.join(directory, 'runtime-manifest.json'), bytes, { flag: 'wx', mode: 0o600 });
      for (const file of manifest.files) {
        signal?.throwIfAborted();
        const filename = path.join(localDirectory, file.name); const info = await this.io.lstat(filename);
        if (!info.isFile() || info.isSymbolicLink() || info.size !== file.size) throw new Error(`Invalid local runtime asset: ${file.name}`);
        await this.io.copyFile(filename, path.join(directory, file.name), fs.constants.COPYFILE_EXCL);
      }
      const runtime = { directory, manifest, distro: `FlexCrew-${id}` };
      await this.store.verify(runtime);
      signal?.throwIfAborted();
      if (this.provisioner) {
        this.provisioner.assertSupported();
        imported = true;
        await this.provisioner.provision(runtime, signal);
      }
      signal?.throwIfAborted();
      await this.io.writeFile(pointer, JSON.stringify({ id, sha256: createHash('sha256').update(bytes).digest('hex') }), { flag: 'wx', mode: 0o600 });
      await this.io.rename(pointer, path.join(this.store.root, 'current.json'));
      published = true;
      await this.pruneSuperseded(id, manifest);
      return manifest.version;
    } catch (error) {
      installError = error;
      throw error;
    } finally {
      try {
        if (!published) {
          if (imported) await this.provisioner!.remove({ directory, distro: `FlexCrew-${id}`, manifest: stagedManifest! });
          await this.io.rm(directory, { recursive: true, force: true });
        }
      } catch (cleanupError) {
        throw new AggregateError([installError, cleanupError], `Runtime installation failed and cleanup needs retry for FlexCrew-${id}. Retained files: ${directory}`);
      } finally {
        await this.io.rm(pointer, { force: true });
        await releaseLock();
      }
    }
  }

  /** Drop older versions and, on Windows, unregister their WSL distributions so they do not accumulate. */
  private async pruneSuperseded(keep: string, manifest: PortableManifest): Promise<void> {
    await pruneVersions(this.store.root, keep, async id => {
      const directory = path.join(this.store.root, 'versions', id);
      if (this.provisioner) await this.provisioner.remove({ directory, distro: `FlexCrew-${id}`, manifest });
      await this.io.rm(directory, { recursive: true, force: true });
    });
  }
}
