import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as https from 'node:https';
import * as os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getHostSetting } from '../../config/env.js';
import { PortableRuntimeInstaller } from './PortableRuntimeInstaller.js';
import { acquireInstallLock, pruneVersions } from './InstallLock.js';
import { NativeRuntimeStore, nativeRuntimeManifestSchema, verifyRuntimeFiles, type NativeRuntimeManifest } from './NativeRuntimeStore.js';

const execute = promisify(execFile);
export interface NativeInstallProgress { phase: string; downloaded: number; total: number }

/** HTTPS-only bounded downloads; no archive extraction or manifest-selected executable paths. */
export async function downloadRuntimeFile(url: URL, target: string, limit: number, signal: AbortSignal, progress?: (bytes: number) => void, redirects = 0): Promise<void> {
  if (url.protocol !== 'https:' || url.username || url.password || redirects > 5) throw new Error('Runtime downloads require HTTPS without credentials and at most five redirects.');
  await new Promise<void>((resolve, reject) => {
    const request = https.get(url, { signal, timeout: 30_000 }, response => {
      void (async () => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
          response.resume();
          if (!response.headers.location) throw new Error('Runtime redirect is missing its location.');
          await downloadRuntimeFile(new URL(response.headers.location, url), target, limit, signal, progress, redirects + 1);
          return;
        }
        if (response.statusCode !== 200) { response.resume(); throw new Error(`Runtime download failed: HTTP ${response.statusCode}.`); }
        const output = await fs.open(target, 'wx', 0o600);
        let size = 0;
        try {
          for await (const chunk of response) {
            const bytes = Buffer.from(chunk);
            size += bytes.length;
            if (size > limit) { response.destroy(); throw new Error('Runtime download exceeds its declared size.'); }
            await output.writeFile(bytes);
            progress?.(size);
          }
          await output.sync();
        } finally { await output.close(); }
      })().then(resolve, reject);
    });
    request.on('timeout', () => request.destroy(new Error('Native runtime download stalled.')));
    request.on('error', reject);
  });
}

export interface NativeInstallerDependencies {
  supportedHost: () => boolean;
  download: typeof downloadRuntimeFile;
  verifySignature: (runner: string, local: boolean) => Promise<void>;
}

async function verifySignature(runner: string, local: boolean): Promise<void> {
  await execute('/usr/bin/codesign', ['--verify', '--strict', runner], { timeout: 30_000 });
  const details = await execute('/usr/bin/codesign', ['-d', '--verbose=4', '--entitlements', ':-', runner], { timeout: 30_000 });
  if (!/<key>\s*com\.apple\.security\.virtualization\s*<\/key>\s*<true\s*\/>/.test(details.stdout + details.stderr)) throw new Error('Runner is missing its Apple virtualization entitlement.');
  if (local) {
    await execute(runner, ['--verify-images', path.join(path.dirname(runner), 'vmlinux-aarch64'), path.join(path.dirname(runner), 'initrd-aarch64.gz')], { timeout: 60_000 });
    return; // Explicit local-build install permits an ad-hoc development signature.
  }
  const ownSignature = await execute('/usr/bin/codesign', ['-d', '--verbose=4', process.execPath], { timeout: 30_000 }).catch(() => ({ stderr: '' }));
  const expected = getHostSetting('VM_SIGNING_TEAM_ID', 'FLEXCREW_VM_SIGNING_TEAM_ID') || /TeamIdentifier=([A-Z0-9]{10})/.exec(ownSignature.stderr)?.[1];
  const actual = /TeamIdentifier=([A-Z0-9]{10})/.exec(details.stderr)?.[1];
  // Outside a signed desktop app (for example the CLI, where process.execPath is node) there is no own
  // team identity to compare with, so FLEXCREW_VM_SIGNING_TEAM_ID must name the trusted publisher.
  if (!expected || actual !== expected) throw new Error('The runtime publisher does not match the configured Apple signing team. Use a signed FlexCrew release, set FLEXCREW_VM_SIGNING_TEAM_ID, or install an explicit local build.');
  await execute('/usr/sbin/spctl', ['--assess', '--type', 'execute', runner], { timeout: 30_000 });
  await execute(runner, ['--verify-images', path.join(path.dirname(runner), 'vmlinux-aarch64'), path.join(path.dirname(runner), 'initrd-aarch64.gz')], { timeout: 60_000 });
}

/** Stages and verifies every artifact before publishing; failed installs preserve the previous runtime. */
export class NativeRuntimeInstaller {
  private readonly dependencies: NativeInstallerDependencies;
  private readonly portableHost: boolean;
  constructor(private readonly store = new NativeRuntimeStore(), dependencies?: NativeInstallerDependencies) {
    this.dependencies = dependencies ?? { download: downloadRuntimeFile, verifySignature, supportedHost: () => process.platform === 'darwin' && process.arch === 'arm64' && Number(os.release().split('.')[0]) >= 21 };
    // Injected dependencies explicitly exercise the Apple installer contract on any test host.
    this.portableHost = !dependencies && (process.platform === 'linux' || process.platform === 'win32');
  }

  async install(options: { baseUrl?: string; localDirectory?: string; onProgress?: (progress: NativeInstallProgress) => void; signal?: AbortSignal } = {}): Promise<string> {
    if (this.portableHost) {
      if (!options.localDirectory) throw new Error('Signed Linux/Windows runtime downloads are not published yet. Build a platform package and choose Install local build.');
      options.signal?.throwIfAborted();
      options.onProgress?.({ phase: 'Verifying and installing the local native runtime', downloaded: 0, total: 0 });
      const version = await new PortableRuntimeInstaller().install(options.localDirectory, options.signal);
      options.onProgress?.({ phase: 'Installed; ready for guest verification', downloaded: 0, total: 0 });
      return version;
    }
    if (!this.dependencies.supportedHost()) throw new Error('This native runtime release supports Apple Silicon Macs only.');
    await fs.mkdir(this.store.root, { recursive: true, mode: 0o700 });
    const releaseLock = await acquireInstallLock(this.store.root, 'A native runtime installation is already in progress.');
    const id = randomUUID();
    const versions = path.join(this.store.root, 'versions');
    const staging = path.join(versions, id);
    const pointer = path.join(this.store.root, `${id}.json`);
    let published = false;
    const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(600_000)]) : AbortSignal.timeout(600_000);
    try {
      await fs.mkdir(staging, { recursive: true, mode: 0o700 });
      const base = new URL(`${(options.baseUrl || getHostSetting('VM_RELEASE_URL', 'FLEXCREW_VM_RELEASE_URL') || 'https://github.com/lablnet/flexcrew/releases/download/vm-latest').replace(/\/$/, '')}/`);
      const manifestPath = path.join(staging, 'runtime-manifest.json');
      const obtain = async (name: string, limit: number, progress?: (bytes: number) => void) => {
        signal.throwIfAborted();
        const target = path.join(staging, name);
        if (options.localDirectory) {
          const source = path.join(options.localDirectory, name);
          const stat = await fs.lstat(source);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit) throw new Error(`Invalid local runtime asset: ${name}`);
          await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
        } else await this.dependencies.download(new URL(name, base), target, limit, signal, progress);
      };
      options.onProgress?.({ phase: 'Reading runtime manifest', downloaded: 0, total: 0 });
      await obtain('runtime-manifest.json', 16384);
      const manifest: NativeRuntimeManifest = nativeRuntimeManifestSchema.parse(JSON.parse(await fs.readFile(manifestPath, 'utf8')));
      const total = manifest.files.reduce((sum, file) => sum + file.size, 0);
      let downloaded = 0;
      for (const file of manifest.files) {
        await obtain(file.name, file.size, bytes => options.onProgress?.({ phase: `Downloading ${file.name}`, downloaded: downloaded + bytes, total }));
        downloaded += file.size;
      }
      const runtime = { directory: staging, manifest, runner: path.join(staging, 'vz-runner'), kernel: path.join(staging, 'vmlinux-aarch64'), initrd: path.join(staging, 'initrd-aarch64.gz') };
      options.onProgress?.({ phase: 'Verifying checksums and signature', downloaded, total });
      await verifyRuntimeFiles(runtime);
      await fs.chmod(runtime.runner, 0o700);
      await this.dependencies.verifySignature(runtime.runner, !!options.localDirectory);
      const capabilities = JSON.parse(await fs.readFile(path.join(staging, 'vz-runner.capabilities.json'), 'utf8'));
      if (capabilities.protocolVersion !== 1 || capabilities.launchProtocol !== 'json-v1' || capabilities.commandTransport !== true || capabilities.sharedDirectories !== true || capabilities.network !== false) throw new Error('Runtime does not implement the required isolated guest protocol.');
      signal.throwIfAborted();
      const digest = createHash('sha256').update(await fs.readFile(manifestPath)).digest('hex');
      await fs.writeFile(pointer, JSON.stringify({ directory: id, manifestSha256: digest }), { mode: 0o600, flag: 'wx' });
      await fs.rename(pointer, path.join(this.store.root, 'current.json'));
      published = true;
      // Superseded versions can be ~1 GB each; drop them now that the new pointer is live.
      await pruneVersions(this.store.root, id);
      options.onProgress?.({ phase: 'Installed; ready for guest verification', downloaded, total });
      return manifest.version;
    } finally {
      if (!published) await fs.rm(staging, { recursive: true, force: true });
      await fs.rm(pointer, { force: true });
      await releaseLock();
    }
  }
}
