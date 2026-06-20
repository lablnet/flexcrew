import { describe, expect, it, vi } from 'vitest';
import { WslRuntimeProvisioner } from '../../../src/execution/hypermachine/WslRuntimeProvisioner.js';
import type { PortableRuntime } from '../../../src/execution/hypermachine/PortableRuntimeStore.js';
import type { NativeProcessHost } from '../../../src/execution/hypermachine/NativeProcessHost.js';

function fixture() {
  const host: NativeProcessHost = { platform: 'win32', arch: 'x64', now: Date.now, executableAvailable: () => true, requireKvmAccess: () => {},
    spawn: () => { throw new Error('not used'); }, stop: async () => {}, execute: vi.fn(async (_binary, args) => args.includes('--check') ? 'flexcrew-wsl-v1\n' : '') };
  const runtime: PortableRuntime = { directory: '/runtime', distro: 'FlexCrew-00000000-0000-4000-8000-000000000000', manifest: { protocolVersion: 1, platform: 'win32', arch: 'x64', version: 'test', files: [] } };
  return { host, runtime, provisioner: new WslRuntimeProvisioner(host) };
}

describe('injected WSL provisioning boundary', () => {
  it('imports version 2, verifies the guest configuration and terminates the owned distribution', async () => {
    const { host, runtime, provisioner } = fixture();
    await provisioner.provision(runtime);
    const calls = vi.mocked(host.execute).mock.calls;
    expect(calls[0][1]).toEqual(expect.arrayContaining(['--import', runtime.distro, '--version', '2']));
    expect(calls[1][1]).toEqual(expect.arrayContaining(['--distribution', runtime.distro, '--check']));
    expect(calls[2][1]).toEqual(['--terminate', runtime.distro]);
    expect(calls.some(([, args]) => args.includes('--shutdown'))).toBe(false);
  });

  it('refuses to terminate or unregister unrelated distributions', async () => {
    const { host, runtime, provisioner } = fixture();
    await expect(provisioner.terminate('Ubuntu')).rejects.toThrow('unowned');
    await expect(provisioner.remove({ ...runtime, distro: 'Ubuntu' })).rejects.toThrow('unowned');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('rejects missing guest configuration verification instead of accepting a successful import alone', async () => {
    const { host, runtime, provisioner } = fixture();
    vi.mocked(host.execute).mockResolvedValue('');
    await expect(provisioner.provision(runtime)).rejects.toThrow('configuration verification failed');
  });
});
