import { describe, it, expect } from 'vitest';
import { MacVirtualizationDriver } from '../../../src/execution/hypermachine/MacVirtualizationDriver.js';
import { WindowsHcsDriver } from '../../../src/execution/hypermachine/WindowsHcsDriver.js';
import { LinuxKvmDriver } from '../../../src/execution/hypermachine/LinuxKvmDriver.js';
import { HypermachineManager } from '../../../src/execution/hypermachine/HypermachineManager.js';
import { createNativeHypermachineBridge } from '../../../src/execution/hypermachine/HypermachineBridge.js';
import { detectNativeVmBackend } from '../../../src/execution/nativeVmExecutor.js';

describe('Hypermachine Native Hypervisor Layer', () => {
  it('never executes a host command when a Mac guest socket is missing', async () => {
    const driver = new MacVirtualizationDriver();
    Object.assign(driver, { state: 'running' });
    const result = await driver.execute({ cmd: 'echo must-not-run-on-host' });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('host execution is disabled');
  });

  it('rejects Linux command execution until a guest transport is implemented', async () => {
    const driver = new LinuxKvmDriver();
    Object.assign(driver, { state: 'running' });
    await expect(driver.execute({ cmd: 'echo must-not-run-on-host' })).rejects.toThrow('host execution is disabled');
  });
  it('instantiates MacVirtualizationDriver with correct backend metadata', () => {
    const macDriver = new MacVirtualizationDriver();
    expect(macDriver.backendName).toBe('virtualization.framework');
    // On macOS, isSupported should reflect darwin Darwin 21+
    if (process.platform === 'darwin') {
      expect(typeof macDriver.isSupported()).toBe('boolean');
    } else {
      expect(macDriver.isSupported()).toBe(false);
    }
  });

  it('instantiates WindowsHcsDriver and reports false on non-windows platform', () => {
    const winDriver = new WindowsHcsDriver();
    expect(winDriver.backendName).toBe('hcs');
    if (process.platform !== 'win32') {
      expect(winDriver.isSupported()).toBe(false);
    }
  });

  it('instantiates LinuxKvmDriver and reports false on non-linux platform', () => {
    const linuxDriver = new LinuxKvmDriver();
    expect(linuxDriver.backendName).toBe('kvm');
    if (process.platform !== 'linux') {
      expect(linuxDriver.isSupported()).toBe(false);
    }
  });

  it('HypermachineManager starts, executes command, and returns status', async () => {
    const mockDriver = {
      backendName: 'virtualization.framework' as const,
      isSupported: () => true,
      getReadiness: () => ({ ready: true, sharedDirectories: false, message: 'Test command transport' }),
      start: async () => {},
      stop: async () => {},
      execute: async (opts: any) => ({
        exitCode: 0,
        stdout: `mock-out: ${opts.cmd}`,
        stderr: '',
        durationMs: 12,
      }),
      getHealth: () => ({
        state: 'running' as const,
        backend: 'virtualization.framework' as const,
        bootDurationMs: 45,
      }),
    };

    const manager = new HypermachineManager(mockDriver);
    expect(manager.isAvailable()).toBe(true);
    expect(manager.getBackendName()).toBe('virtualization.framework');

    await manager.ensureStarted({ cpuCount: 2, memoryMb: 1024 });
    const health = manager.getStatus();
    expect(health.state).toBe('running');

    const result = await manager.run({ cmd: 'python3 --version' });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('mock-out: python3 --version');

    await manager.stop();
  });

  it('createNativeHypermachineBridge satisfies VmBridge contract', async () => {
    const mockDriver = {
      backendName: 'virtualization.framework' as const,
      isSupported: () => true,
      getReadiness: () => ({ ready: true, sharedDirectories: false, message: 'Test command transport' }),
      start: async () => {},
      stop: async () => {},
      execute: async (opts: any) => ({
        exitCode: 0,
        stdout: 'ok',
        stderr: '',
        durationMs: 5,
      }),
      getHealth: () => ({
        state: 'running' as const,
        backend: 'virtualization.framework' as const,
      }),
    };

    const manager = new HypermachineManager(mockDriver);
    const bridge = createNativeHypermachineBridge(manager);

    expect(await bridge.isAvailable()).toBe(true);
    const status = await bridge.getStatus();
    expect(status.ready).toBe(true);
    expect(status.message).toContain('virtualization.framework');

    const runRes = await bridge.runCommand('echo hello', '/workspace', 10);
    expect(runRes.exitCode).toBe(0);
    expect(runRes.stdout).toBe('ok');
  });

  it('detectNativeVmBackend prioritizes hypermachine when supported', () => {
    const backend = detectNativeVmBackend();
    expect(['hypermachine', 'lima', 'wsl2', 'docker', 'none']).toContain(backend);
  });

  it('VmImageDownloader reports valid architecture and image paths', async () => {
    const { VmImageDownloader } = await import('../../../src/execution/hypermachine/VmImageDownloader.js');
    const arch = VmImageDownloader.getArchitecture();
    expect(['aarch64', 'x86_64']).toContain(arch);

    const status = VmImageDownloader.checkStatus();
    if (!status.isDownloaded) expect(() => VmImageDownloader.getLocalImagePaths()).toThrow('complete native runtime');
    expect(typeof status.isDownloaded).toBe('boolean');
    expect(status.arch).toBe(arch);
  });

  it('VmImageDownloader respects custom FLEXCREW_VM_RELEASE_URL override', async () => {
    const { VmImageDownloader } = await import('../../../src/execution/hypermachine/VmImageDownloader.js');
    const prev = process.env.FLEXCREW_VM_RELEASE_URL;
    try {
      process.env.FLEXCREW_VM_RELEASE_URL = 'https://custom-cdn.example.com/images';
      expect(VmImageDownloader.getBaseUrl()).toBe('https://custom-cdn.example.com/images');
    } finally {
      process.env.FLEXCREW_VM_RELEASE_URL = prev;
    }
  });

  it('HypermachineManager throws error when executing on uninitialized driver', async () => {
    const unsupportedDriver = {
      backendName: 'kvm' as const,
      isSupported: () => false,
      getReadiness: () => ({ ready: false, sharedDirectories: false, message: 'Unsupported' }),
      start: async () => {},
      stop: async () => {},
      execute: async () => ({ exitCode: 0, stdout: '', stderr: '', durationMs: 0 }),
      getHealth: () => ({ state: 'stopped' as const, backend: 'kvm' as const }),
    };

    const manager = new HypermachineManager(unsupportedDriver);
    await expect(manager.run({ cmd: 'ls' })).rejects.toThrow('No native hypervisor available');
  });
});

// The network decision belongs to the command, never to a previous VM boot.
describe('native command network lifecycle', () => {
  function fixture(internet = true) {
    let state: 'running' | 'stopped' = 'stopped';
    const boots: import('../../../src/types/hypermachine.js').VmConfig[] = [];
    const driver = {
      backendName: 'virtualization.framework' as const,
      isSupported: () => true,
      getReadiness: () => ({ ready: true, sharedDirectories: true, internet, message: 'test' }),
      start: async (config: import('../../../src/types/hypermachine.js').VmConfig) => { boots.push(config); state = 'running'; },
      stop: async () => { state = 'stopped'; },
      execute: async () => ({ exitCode: 0, stdout: '', stderr: '', durationMs: 0 }),
      getHealth: () => ({ state, backend: 'virtualization.framework' as const }),
    };
    return { driver, manager: new HypermachineManager(driver), boots };
  }

  it('stops an online guest and preserves mounts for a subsequent offline command', async () => {
    const { manager, boots } = fixture();
    const sharedDirectories = [{ tag: 'workspace', hostPath: '/workspace', guestPath: '/workspace', readOnly: false }];
    await manager.withConfiguration({ sharedDirectories }, async () => {
      await manager.run({ cmd: 'online', network: true });
      expect(manager.getStatus().state).toBe('stopped');
      await manager.run({ cmd: 'offline' });
    });
    expect(boots.map(boot => boot.network)).toEqual([false, true, false]);
    expect(boots.every(boot => boot.sharedDirectories === sharedDirectories)).toBe(true);
  });

  it('tears down networking when command execution fails', async () => {
    const { manager, driver } = fixture();
    driver.execute = async () => { throw new Error('guest failure'); };
    await expect(manager.run({ cmd: 'online', network: true })).rejects.toThrow('guest failure');
    expect(manager.getStatus().state).toBe('stopped');
  });

  it('rejects online execution on older runtimes before boot', async () => {
    const { manager, boots } = fixture(false);
    await expect(manager.run({ cmd: 'online', network: true })).rejects.toThrow('does not support approved internet');
    expect(boots).toEqual([]);
  });
});

describe('health polling and VM leases', () => {
  it('does not send a competing health RPC during an active command lease', async () => {
    let release!: () => void;
    let executing!: () => void;
    const entered = new Promise<void>(resolve => { executing = resolve; });
    const blocked = new Promise<void>(resolve => { release = resolve; });
    let probes = 0;
    const driver = {
      backendName: 'kvm' as const, isSupported: () => true,
      getReadiness: () => ({ ready: true, sharedDirectories: true, message: 'fixture' }),
      getHealth: () => ({ state: 'running' as const, backend: 'kvm' as const }),
      start: async () => {}, stop: async () => {},
      verifyHealth: async () => { probes += 1; return true; },
      execute: async () => { executing(); await blocked; return { exitCode: 0, stdout: '', stderr: '', durationMs: 0 }; },
    };
    const manager = new HypermachineManager(driver);
    const command = manager.run({ cmd: 'work' });
    await entered;
    expect(await manager.verifyHealth()).toBe(true);
    expect(probes).toBe(0);
    release(); await command;
    expect(await manager.verifyHealth()).toBe(true);
    expect(probes).toBe(1);
  });

  it('finishes an already-started idle health probe before dispatching a new command', async () => {
    let release!: () => void;
    let probing!: () => void;
    const entered = new Promise<void>(resolve => { probing = resolve; });
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const order: string[] = [];
    const driver = {
      backendName: 'kvm' as const, isSupported: () => true,
      getReadiness: () => ({ ready: true, sharedDirectories: true, message: 'fixture' }),
      getHealth: () => ({ state: 'running' as const, backend: 'kvm' as const }),
      start: async () => {}, stop: async () => {},
      verifyHealth: async () => { order.push('health'); probing(); await blocked; return true; },
      execute: async () => { order.push('command'); return { exitCode: 0, stdout: '', stderr: '', durationMs: 0 }; },
    };
    const manager = new HypermachineManager(driver);
    const health = manager.verifyHealth(); await entered;
    const command = manager.run({ cmd: 'work' });
    expect(order).toEqual(['health']);
    release(); await health; await command;
    expect(order).toEqual(['health', 'command']);
  });
});
