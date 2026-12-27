import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { createHash } from 'node:crypto';
import { PortableRuntimeStore, type PortableRuntime } from '../../../src/execution/hypermachine/PortableRuntimeStore.js';
import { linuxQemuArguments } from '../../../src/execution/hypermachine/QemuLaunch.js';
import { validateNativeShares } from '../../../src/execution/hypermachine/NativeSharePolicy.js';
import { PortableRuntimeInstaller } from '../../../src/execution/hypermachine/PortableRuntimeInstaller.js';
import { linkOrSkip } from '../support/links.js';

const roots: string[] = [];
const temporary = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-portable-')); roots.push(root); return root; };
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
function packageFixture() {
  const source = temporary();
  const files = ['kernel', 'initrd.gz'].map(name => {
    const bytes = Buffer.from(`fixture-${name}`); fs.writeFileSync(path.join(source, name), bytes);
    return { name, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(source, 'runtime-manifest.json'), JSON.stringify({ protocolVersion: 1, platform: 'linux', arch: process.arch, version: 'test', files }));
  return source;
}

describe('portable native runtime installation', () => {
  it('publishes verified immutable assets and detects same-size tampering before boot', async () => {
    const store = new PortableRuntimeStore('linux', process.arch, temporary());
    expect(await new PortableRuntimeInstaller(store).install(packageFixture())).toBe('test');
    const runtime = store.read()!;
    await store.verify(runtime);
    fs.writeFileSync(path.join(runtime.directory, 'kernel'), Buffer.alloc(runtime.manifest.files[0].size));
    await expect(store.verify(runtime)).rejects.toThrow('checksum');
  });

  it('preserves the previous pointer when an update checksum fails', async () => {
    const store = new PortableRuntimeStore('linux', process.arch, temporary());
    const source = packageFixture(); await new PortableRuntimeInstaller(store).install(source);
    const before = store.read()!.directory;
    fs.writeFileSync(path.join(source, 'kernel'), Buffer.alloc(fs.statSync(path.join(source, 'kernel')).size));
    await expect(new PortableRuntimeInstaller(store).install(source)).rejects.toThrow('checksum');
    expect(store.read()!.directory).toBe(before);
    expect(fs.existsSync(path.join(store.root, 'install.lock'))).toBe(false);
  });

  it('preserves the active installation and releases the lock when WSL rollback needs retry', async () => {
    const source = temporary();
    const bytes = Buffer.from('fixture-rootfs');
    fs.writeFileSync(path.join(source, 'rootfs.tar'), bytes);
    fs.writeFileSync(path.join(source, 'runtime-manifest.json'), JSON.stringify({ protocolVersion: 1, platform: 'win32', arch: process.arch, version: 'test', files: [
      { name: 'rootfs.tar', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') },
    ] }));
    const store = new PortableRuntimeStore('win32', process.arch, temporary());
    const provisioner = { assertSupported: () => {}, provision: vi.fn(async (_runtime: PortableRuntime) => {}), remove: vi.fn(async (_runtime: PortableRuntime) => {}) };
    const installer = new PortableRuntimeInstaller(store, provisioner);
    await installer.install(source);
    const active = store.read()!.directory;
    provisioner.provision.mockRejectedValueOnce(new Error('import failed'));
    provisioner.remove.mockRejectedValueOnce(new Error('unregister failed'));
    await expect(installer.install(source)).rejects.toThrow('cleanup needs retry');
    expect(store.read()!.directory).toBe(active);
    expect(fs.existsSync(path.join(store.root, 'install.lock'))).toBe(false);
    const attempted = provisioner.remove.mock.calls[0][0];
    expect(fs.existsSync(attempted.directory)).toBe(true);
    expect(provisioner.remove).toHaveBeenCalledOnce();
  });

  it('rejects host mismatches, modified manifests, and symlink assets', async (context) => {
    const source = packageFixture();
    await expect(new PortableRuntimeInstaller(new PortableRuntimeStore('win32', process.arch, temporary())).install(source)).rejects.toThrow('platform/architecture');
    const store = new PortableRuntimeStore('linux', process.arch, temporary());
    await new PortableRuntimeInstaller(store).install(source);
    fs.appendFileSync(path.join(store.read()!.directory, 'runtime-manifest.json'), ' ');
    expect(() => store.read()).toThrow('modified');
    fs.renameSync(path.join(source, 'kernel'), path.join(source, 'original'));
    linkOrSkip(context, path.join(source, 'original'), path.join(source, 'kernel'));
    await expect(new PortableRuntimeInstaller(new PortableRuntimeStore('linux', process.arch, temporary())).install(source)).rejects.toThrow('Invalid local runtime asset');
  });
});

describe('native export policy and KVM argv', () => {
  it('rejects host roots, home, duplicate/overlapping guest paths and option delimiters', () => {
    const workspace = fs.realpathSync(temporary());
    const share = { tag: 'workspace', hostPath: workspace, guestPath: '/workspace', readOnly: false };
    expect(() => validateNativeShares([share])).not.toThrow();
    for (const hostPath of [path.parse(workspace).root, fs.realpathSync(os.homedir())]) expect(() => validateNativeShares([{ ...share, hostPath }])).toThrow('specific canonical');
    expect(() => validateNativeShares([share, { ...share, tag: 'skill', guestPath: '/workspace/nested' }])).toThrow('overlapping');
    const comma = path.join(workspace, 'bad,option'); fs.mkdirSync(comma);
    expect(() => validateNativeShares([{ ...share, hostPath: comma }])).toThrow('specific canonical');
    expect(() => validateNativeShares([{ ...share, guestPath: '/etc' }])).toThrow('guest share');
  });

  it('exports only selected directories, enforces RO skills and never uses software fallback or a host socket', () => {
    const runtime = { directory: '/runtime', distro: 'unused', manifest: { protocolVersion: 1 as const, platform: 'linux' as const, arch: 'x64' as const, version: 'test', files: [] } };
    const config = { cpuCount: 2, memoryMb: 2048, vsockPort: 52, sharedDirectories: [
      { tag: 'workspace', hostPath: '/selected/work', guestPath: '/workspace', readOnly: false },
      { tag: 'skill', hostPath: '/selected/skill', guestPath: '/skills/test', readOnly: true },
    ] };
    const args = linuxQemuArguments(config, runtime);
    expect(args).toEqual(expect.arrayContaining(['-accel', 'kvm', '-nic', 'none', 'stdio,id=control,signal=off', 'local,id=share1,path=/selected/skill,security_model=none,readonly=on']));
    expect(args.join(' ')).not.toMatch(/tcg|hostfwd|virtfs.*path=\/[, ]/);
    const online = linuxQemuArguments({ ...config, network: true }, runtime);
    expect(online).toEqual(expect.arrayContaining(['-netdev', 'user,id=internet,ipv6=off']));
    expect(online).not.toContain('-nic');
  });
});
