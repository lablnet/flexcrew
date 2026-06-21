import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as https from 'node:https';
import * as os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getHostSetting } from '../../config/env.js';
import type { RuntimeInstallOptions, RuntimeInstaller } from './RuntimeInstaller.js';
import { acquireInstallLock, pruneVersions } from './InstallLock.js';
import { NativeRuntimeStore, nativeRuntimeManifestSchema, verifyRuntimeFiles, type InstalledNativeRuntime, type NativeRuntimeManifest } from './NativeRuntimeStore.js';

const execute = promisify(execFile);
export type { NativeInstallProgress } from './RuntimeInstaller.js';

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

const CODESIGN = '/usr/bin/codesign';
const TOOL_TIMEOUT_MS = 30_000;
const IMAGE_VERIFY_TIMEOUT_MS = 60_000;
const INSTALL_TIMEOUT_MS = 600_000;
const MANIFEST_LIMIT_BYTES = 16384;
const DEFAULT_RELEASE_URL = 'https://github.com/lablnet/flexcrew/releases/download/vm-latest';
const VIRTUALIZATION_ENTITLEMENT = /<key>\s*com\.apple\.security\.virtualization\s*<\/key>\s*<true\s*\/>/;
const TEAM_IDENTIFIER = /TeamIdentifier=([A-Z0-9]{10})/;

function assertVirtualizationEntitlement(codesignDetails: string): void {
  if (!VIRTUALIZATION_ENTITLEMENT.test(codesignDetails)) throw new Error('Runner is missing its Apple virtualization entitlement.');
}

/** The runner must be signed by the team of the running app, or by the team named in configuration. */
async function expectedTeamIdentifier(): Promise<string | undefined> {
  const configured = getHostSetting('VM_SIGNING_TEAM_ID', 'FLEXCREW_VM_SIGNING_TEAM_ID');
  if (configured) return configured;
  const own = await execute(CODESIGN, ['-d', '--verbose=4', process.execPath], { timeout: TOOL_TIMEOUT_MS }).catch(() => ({ stderr: '' }));
  return TEAM_IDENTIFIER.exec(own.stderr)?.[1];
}

function assertTrustedPublisher(expected: string | undefined, runnerDetails: string): void {
  const actual = TEAM_IDENTIFIER.exec(runnerDetails)?.[1];
  // Outside a signed desktop app (for example the CLI, where process.execPath is node) there is no own
  // team identity to compare with, so FLEXCREW_VM_SIGNING_TEAM_ID must name the trusted publisher.
  if (!expected || actual !== expected) throw new Error('The runtime publisher does not match the configured Apple signing team. Use a signed FlexCrew release, set FLEXCREW_VM_SIGNING_TEAM_ID, or install an explicit local build.');
}

/** The runner re-checks the kernel and initrd it will boot, independent of the manifest checksums. */
async function verifyRunnerImages(runner: string): Promise<void> {
  const directory = path.dirname(runner);
  await execute(runner, ['--verify-images', path.join(directory, 'vmlinux-aarch64'), path.join(directory, 'initrd-aarch64.gz')], { timeout: IMAGE_VERIFY_TIMEOUT_MS });
}

async function verifySignature(runner: string, local: boolean): Promise<void> {
  await execute(CODESIGN, ['--verify', '--strict', runner], { timeout: TOOL_TIMEOUT_MS });
  const details = await execute(CODESIGN, ['-d', '--verbose=4', '--entitlements', ':-', runner], { timeout: TOOL_TIMEOUT_MS });
  assertVirtualizationEntitlement(details.stdout + details.stderr);
  // An explicit local-build install permits an ad-hoc development signature, so publisher trust is skipped.
  if (!local) {
    assertTrustedPublisher(await expectedTeamIdentifier(), details.stderr);
    await execute('/usr/sbin/spctl', ['--assess', '--type', 'execute', runner], { timeout: TOOL_TIMEOUT_MS });
  }
  await verifyRunnerImages(runner);
}

function assertRequiredCapabilities(capabilities: Record<string, unknown>): void {
  const compatible = capabilities.protocolVersion === 1 && capabilities.launchProtocol === 'json-v1'
    && capabilities.commandTransport === true && capabilities.sharedDirectories === true && capabilities.network === false;
  if (!compatible) throw new Error('Runtime does not implement the required isolated guest protocol.');
}

interface StagedRuntime { runtime: InstalledNativeRuntime; manifest: NativeRuntimeManifest; downloaded: number; total: number }

/** Apple Silicon installer: stages and verifies every artifact before publishing; failed installs preserve the previous runtime. */
export class NativeRuntimeInstaller implements RuntimeInstaller {
  private readonly dependencies: NativeInstallerDependencies;
  constructor(private readonly store = new NativeRuntimeStore(), dependencies?: NativeInstallerDependencies) {
    this.dependencies = dependencies ?? { download: downloadRuntimeFile, verifySignature, supportedHost: () => process.platform === 'darwin' && process.arch === 'arm64' && Number(os.release().split('.')[0]) >= 21 };
  }

  /** Lock, then stage → verify → publish; anything unpublished is removed so the previous runtime stays intact. */
  async install(options: RuntimeInstallOptions = {}): Promise<string> {
    if (!this.dependencies.supportedHost()) throw new Error('This native runtime release supports Apple Silicon Macs only.');
    await fs.mkdir(this.store.root, { recursive: true, mode: 0o700 });
    const releaseLock = await acquireInstallLock(this.store.root, 'A native runtime installation is already in progress.');
    const id = randomUUID();
    const staging = path.join(this.store.root, 'versions', id);
    const pointer = path.join(this.store.root, `${id}.json`);
    const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(INSTALL_TIMEOUT_MS)]) : AbortSignal.timeout(INSTALL_TIMEOUT_MS);
    let published = false;
    try {
      const staged = await this.stage(options, staging, signal);
      options.onProgress?.({ phase: 'Verifying checksums and signature', downloaded: staged.downloaded, total: staged.total });
      await this.verify(staged, !!options.localDirectory);
      signal.throwIfAborted();
      await this.publish(id, staging, pointer);
      published = true;
      // Superseded versions can be ~1 GB each; drop them now that the new pointer is live.
      await pruneVersions(this.store.root, id);
      options.onProgress?.({ phase: 'Installed; ready for guest verification', downloaded: staged.downloaded, total: staged.total });
      return staged.manifest.version;
    } finally {
      if (!published) await fs.rm(staging, { recursive: true, force: true });
      await fs.rm(pointer, { force: true });
      await releaseLock();
    }
  }

  /** Copy (local build) or download (release) the manifest and every asset it lists into a private directory. */
  private async stage(options: RuntimeInstallOptions, staging: string, signal: AbortSignal): Promise<StagedRuntime> {
    await fs.mkdir(staging, { recursive: true, mode: 0o700 });
    const base = new URL(`${(options.baseUrl || getHostSetting('VM_RELEASE_URL', 'FLEXCREW_VM_RELEASE_URL') || DEFAULT_RELEASE_URL).replace(/\/$/, '')}/`);
    const obtain = async (name: string, limit: number, progress?: (bytes: number) => void) => {
      signal.throwIfAborted();
      const target = path.join(staging, name);
      if (!options.localDirectory) { await this.dependencies.download(new URL(name, base), target, limit, signal, progress); return; }
      const source = path.join(options.localDirectory, name);
      const stat = await fs.lstat(source);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit) throw new Error(`Invalid local runtime asset: ${name}`);
      await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
    };
    options.onProgress?.({ phase: 'Reading runtime manifest', downloaded: 0, total: 0 });
    await obtain('runtime-manifest.json', MANIFEST_LIMIT_BYTES);
    const manifest = nativeRuntimeManifestSchema.parse(JSON.parse(await fs.readFile(path.join(staging, 'runtime-manifest.json'), 'utf8')));
    const total = manifest.files.reduce((sum, file) => sum + file.size, 0);
    let downloaded = 0;
    for (const file of manifest.files) {
      await obtain(file.name, file.size, bytes => options.onProgress?.({ phase: `Downloading ${file.name}`, downloaded: downloaded + bytes, total }));
      downloaded += file.size;
    }
    const runtime: InstalledNativeRuntime = { directory: staging, manifest, runner: path.join(staging, 'vz-runner'), kernel: path.join(staging, 'vmlinux-aarch64'), initrd: path.join(staging, 'initrd-aarch64.gz') };
    return { runtime, manifest, downloaded, total };
  }

  /** Checksums, code signature and the runner's declared guest protocol must all pass before activation. */
  private async verify({ runtime }: StagedRuntime, local: boolean): Promise<void> {
    await verifyRuntimeFiles(runtime);
    await fs.chmod(runtime.runner, 0o700);
    await this.dependencies.verifySignature(runtime.runner, local);
    assertRequiredCapabilities(JSON.parse(await fs.readFile(path.join(runtime.directory, 'vz-runner.capabilities.json'), 'utf8')));
  }

  /** Atomic activation: write a pointer file next to `current.json`, then rename it over. */
  private async publish(id: string, staging: string, pointer: string): Promise<void> {
    const digest = createHash('sha256').update(await fs.readFile(path.join(staging, 'runtime-manifest.json'))).digest('hex');
    await fs.writeFile(pointer, JSON.stringify({ directory: id, manifestSha256: digest }), { mode: 0o600, flag: 'wx' });
    await fs.rename(pointer, path.join(this.store.root, 'current.json'));
  }
}
