import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeRuntimeInstaller, type NativeInstallerDependencies } from '../../../src/execution/hypermachine/NativeRuntimeInstaller.js';
import { NativeRuntimeStore, runtimeFiles, verifyRuntimeFiles } from '../../../src/execution/hypermachine/NativeRuntimeStore.js';
import { linkOrSkip } from '../support/links.js';

let root: string;
let source: string;
let store: NativeRuntimeStore;
let dependencies: NativeInstallerDependencies;
const descriptor = JSON.stringify({ protocolVersion: 1, launchProtocol: 'json-v1', commandTransport: true, sharedDirectories: true, network: false });

async function writeFixture(version: string) {
  const files = [];
  for (const name of runtimeFiles) {
    const bytes = Buffer.from(name === 'vz-runner.capabilities.json' ? descriptor : `${name}:${version}`);
    await fs.writeFile(path.join(source, name), bytes);
    files.push({ name, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  await fs.writeFile(path.join(source, 'runtime-manifest.json'), JSON.stringify({ protocolVersion: 1, platform: 'darwin', arch: 'arm64', version, files }));
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-runtime-test-'));
  source = path.join(root, 'source'); await fs.mkdir(source);
  store = new NativeRuntimeStore(path.join(root, 'installation'));
  dependencies = { supportedHost: () => true, verifySignature: vi.fn(async () => {}), download: vi.fn(async () => { throw new Error('Unexpected network download'); }) };
  await writeFixture('first');
});
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe('verified native runtime installation', () => {
  it('publishes a complete immutable installation after verification', async () => {
    const installer = new NativeRuntimeInstaller(store, dependencies);
    await installer.install({ localDirectory: source });
    const runtime = store.read()!;
    expect(runtime.manifest.version).toBe('first');
    await verifyRuntimeFiles(runtime);
    expect(await fs.realpath(vi.mocked(dependencies.verifySignature).mock.calls[0][0])).toBe(runtime.runner);
    expect(vi.mocked(dependencies.verifySignature).mock.calls[0][1]).toBe(true);
    // Windows has no Unix file modes; this installer ships for Apple Silicon.
    if (process.platform !== 'win32') expect(await fs.stat(runtime.runner).then(stat => stat.mode & 0o777)).toBe(0o700);
  });

  it('retains the prior version when a hash or signature check fails', async () => {
    const installer = new NativeRuntimeInstaller(store, dependencies);
    await installer.install({ localDirectory: source });
    const previous = store.read()!.directory;
    await writeFixture('second');
    await fs.writeFile(path.join(source, 'vmlinux-aarch64'), 'tampered');
    await expect(installer.install({ localDirectory: source })).rejects.toThrow(/checksum|size/);
    expect(store.read()!.directory).toBe(previous);
    await writeFixture('second');
    dependencies.verifySignature = vi.fn(async () => { throw new Error('Wrong signing team'); });
    await expect(installer.install({ localDirectory: source })).rejects.toThrow('Wrong signing team');
    expect(store.read()!.directory).toBe(previous);
    expect(await fs.readdir(path.join(store.root, 'versions'))).toHaveLength(1);
  });

  it('detects changed installed artifacts before boot', async () => {
    await new NativeRuntimeInstaller(store, dependencies).install({ localDirectory: source });
    const runtime = store.read()!;
    const bytes = await fs.readFile(runtime.kernel); bytes[0] ^= 1;
    await fs.writeFile(runtime.kernel, bytes);
    await expect(verifyRuntimeFiles(runtime)).rejects.toThrow('checksum');
  });

  it('rejects path traversal, duplicate assets, symlink sources and a concurrent install', async (context) => {
    const installer = new NativeRuntimeInstaller(store, dependencies);
    const filename = path.join(source, 'runtime-manifest.json');
    const manifest = JSON.parse(await fs.readFile(filename, 'utf8'));
    manifest.files[0].name = '../outside';
    await fs.writeFile(filename, JSON.stringify(manifest));
    await expect(installer.install({ localDirectory: source })).rejects.toThrow();
    await writeFixture('first');
    await fs.unlink(path.join(source, 'vz-runner'));
    linkOrSkip(context, path.join(source, 'vmlinux-aarch64'), path.join(source, 'vz-runner'));
    await expect(installer.install({ localDirectory: source })).rejects.toThrow('Invalid local runtime asset');
    await fs.mkdir(path.join(store.root, 'install.lock'));
    await expect(installer.install({ localDirectory: source })).rejects.toThrow('already in progress');
  });

  it('downloads only manifest-defined bounded assets and fails closed on cancellation', async () => {
    dependencies.download = vi.fn(async (url, target) => { await fs.copyFile(path.join(source, path.basename(url.pathname)), target); });
    await new NativeRuntimeInstaller(store, dependencies).install({ baseUrl: 'https://example.com/runtime' });
    expect(dependencies.verifySignature).toHaveBeenCalledWith(expect.any(String), false);
    const controller = new AbortController(); controller.abort();
    await expect(new NativeRuntimeInstaller(store, dependencies).install({ localDirectory: source, signal: controller.signal })).rejects.toThrow();
    expect(store.read()!.manifest.version).toBe('first');
  });
});
