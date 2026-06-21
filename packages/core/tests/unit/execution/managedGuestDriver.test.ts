import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { ManagedGuestDriver } from '../../../src/execution/hypermachine/ManagedGuestDriver.js';
import { LinuxGuestPlatform, WindowsGuestPlatform } from '../../../src/execution/hypermachine/NativeGuestPlatform.js';
import type { NativeProcessHost } from '../../../src/execution/hypermachine/NativeProcessHost.js';
import type { PortableRuntime } from '../../../src/execution/hypermachine/PortableRuntimeStore.js';

const config = { cpuCount: 2, memoryMb: 2048, vsockPort: 52, sharedDirectories: [] };
function fixture(platform: 'linux' | 'win32', mismatch = false) {
  const requests: Record<string, unknown>[] = [];
  let holdHealth = false;
  const child = Object.assign(new EventEmitter(), { pid: 123, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null as number | null, signalCode: null });
  const respond = (request: Record<string, unknown>) => child.stdout.write(JSON.stringify({ exitCode: 0, ready: true, protocolVersion: 1,
    mounts: mismatch ? [{ unexpected: true }] : request.mounts, network: request.network, stdout: request.op ? '' : 'guest-output' }) + '\n');
  child.stdin.on('data', data => {
    const request = JSON.parse(data.toString()); requests.push(request);
    if (!holdHealth || request.op !== 'health') queueMicrotask(() => respond(request));
  });
  const host: NativeProcessHost = {
    platform, arch: 'x64', now: () => 0, executableAvailable: () => true, requireKvmAccess: () => {},
    execute: vi.fn(async () => 'kvm virtio-9p-pci virtserialport'),
    spawn: vi.fn(() => child as unknown as ChildProcessWithoutNullStreams),
    stop: vi.fn(async () => { child.exitCode = 0; child.emit('exit', 0, null); }),
  };
  const runtime: PortableRuntime = { directory: '/runtime', distro: 'FlexCrew-00000000-0000-4000-8000-000000000000', manifest: { protocolVersion: 1, platform, arch: 'x64', version: 'test', files: [] } };
  const store = { read: vi.fn(() => runtime), verify: vi.fn(async () => {}) };
  const adapter = platform === 'linux' ? new LinuxGuestPlatform(host, () => undefined, () => {}) : new WindowsGuestPlatform(host, undefined, () => {});
  const driver = new ManagedGuestDriver(adapter, store, { host, getSignal: () => undefined });
  return { driver, host, store, runtime, requests, respond, child, holdHealth: () => { holdHealth = true; } };
}

describe('managed native guest lifecycle with injected platform/process ports', () => {
  it('launches only the dedicated WSL distribution and terminates it after stopping its private process', async () => {
    const { driver, host, runtime } = fixture('win32');
    await driver.start(config);
    expect(driver.getHealth().state).toBe('running');
    expect(host.spawn).toHaveBeenCalledWith('wsl.exe', expect.arrayContaining(['--distribution', runtime.distro, '--net', '--mount', '--pid', '--ipc', '--network', 'off']));
    expect(await driver.execute({ cmd: 'hello' })).toMatchObject({ exitCode: 0, stdout: 'guest-output' });
    await driver.stop();
    expect(host.execute).toHaveBeenCalledWith('wsl.exe', ['--terminate', runtime.distro], expect.anything());
  });

  it('rejects a guest whose mount evidence differs from the selected exports', async () => {
    const { driver, host } = fixture('linux', true);
    await expect(driver.start(config)).rejects.toThrow('verification failed');
    expect(driver.getHealth().state).toBe('error');
    expect(host.stop).toHaveBeenCalledOnce();
  });

  it('uses KVM and enables NAT only for an explicitly online boot', async () => {
    const { driver, host } = fixture('linux');
    await driver.start({ ...config, network: true });
    expect(host.spawn).toHaveBeenCalledWith('qemu-system-x86_64', expect.arrayContaining(['-accel', 'kvm', '-netdev', 'user,id=internet,ipv6=off']));
    expect(driver.getHealth().networkEnabled).toBe(true);
    await driver.stop();
  });

  it('verifies package checksums before launching a native process', async () => {
    const { driver, host, store } = fixture('linux');
    store.verify.mockRejectedValueOnce(new Error('checksum failed'));
    await expect(driver.start(config)).rejects.toThrow('checksum failed');
    expect(host.spawn).not.toHaveBeenCalled();
  });

  it('allows a command arriving during a health probe to run after the probe completes', async () => {
    const test = fixture('linux'); await test.driver.start(config); test.holdHealth();
    const health = test.driver.verifyHealth();
    await vi.waitFor(() => expect(test.requests.some(request => request.op === 'health')).toBe(true));
    const command = test.driver.execute({ cmd: 'work' });
    expect(test.requests.some(request => request.cmd === 'work')).toBe(false);
    test.respond(test.requests.find(request => request.op === 'health')!);
    expect(await health).toBe(true);
    expect(await command).toMatchObject({ exitCode: 0, stdout: 'guest-output' });
    await test.driver.stop();
  });

  it('retains the WSL identity when termination fails and retries it without re-stopping a finished process', async () => {
    const { driver, host, runtime } = fixture('win32'); await driver.start({ ...config, network: true });
    vi.mocked(host.execute).mockRejectedValueOnce(new Error('termination denied'));
    await expect(driver.stop()).rejects.toThrow('retry Stop');
    expect(driver.getHealth()).toMatchObject({ state: 'error', networkEnabled: true });
    await driver.stop();
    const stops = vi.mocked(host.execute).mock.calls.filter(([, args]) => args[0] === '--terminate');
    expect(stops.map(([, args]) => args[1])).toEqual([runtime.distro, runtime.distro]);
    expect(host.stop).toHaveBeenCalledOnce();
    expect(driver.getHealth()).toMatchObject({ state: 'stopped', networkEnabled: false, error: undefined });
  });

  it('retains a process after stop failure, and a new start cannot launch until cleanup succeeds', async () => {
    const { driver, host } = fixture('linux'); await driver.start(config);
    vi.mocked(host.stop).mockRejectedValueOnce(new Error('process stuck')).mockRejectedValueOnce(new Error('still stuck'));
    await expect(driver.stop()).rejects.toThrow('retry Stop');
    await expect(driver.start(config)).rejects.toThrow('retry Stop');
    expect(host.spawn).toHaveBeenCalledOnce();
    await driver.stop();
    expect(host.stop).toHaveBeenCalledTimes(3);
  });

  it('coalesces concurrent stops into one cleanup attempt', async () => {
    const { driver, host } = fixture('win32'); await driver.start(config);
    await Promise.all([driver.stop(), driver.stop(), driver.stop()]);
    expect(host.stop).toHaveBeenCalledOnce();
    expect(vi.mocked(host.execute).mock.calls.filter(([, args]) => args[0] === '--terminate')).toHaveLength(1);
  });
});
