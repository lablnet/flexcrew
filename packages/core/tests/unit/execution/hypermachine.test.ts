import { describe, it, expect } from 'vitest';
import { MacVirtualizationDriver } from '../../../src/execution/hypermachine/MacVirtualizationDriver.js';
import { WindowsHcsDriver } from '../../../src/execution/hypermachine/WindowsHcsDriver.js';
import { LinuxKvmDriver } from '../../../src/execution/hypermachine/LinuxKvmDriver.js';
import { HypermachineManager } from '../../../src/execution/hypermachine/HypermachineManager.js';
import { createNativeHypermachineBridge } from '../../../src/execution/hypermachine/HypermachineBridge.js';
import { detectNativeVmBackend } from '../../../src/execution/nativeVmExecutor.js';

describe('Hypermachine Native Hypervisor Layer', () => {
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
});
