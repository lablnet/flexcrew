import { afterEach, describe, expect, it, vi } from 'vitest';
import { setVmBridge } from '../../../../src/services/bridge/vmBridge.js';
import { runSkillInVm } from '../../../../src/services/skills/SkillVmExecutor.js';

afterEach(() => setVmBridge(null));

describe('skill VM boundary', () => {
  it('rejects absent, legacy and container transports without running commands', async () => {
    expect(await runSkillInVm('echo test', '/workspace', 10)).toMatchObject({ tier: 'vm-unavailable' });
    const runCommand = vi.fn();
    for (const isolation of [undefined, 'container'] as const) {
      setVmBridge({ isolation, isAvailable: async () => true, runCommand, getStatus: async () => ({ ready: true, message: '' }) });
      expect(await runSkillInVm('echo test', '/workspace', 10)).toMatchObject({ tier: 'vm-unavailable' });
    }
    expect(runCommand).not.toHaveBeenCalled();
  });

  it('requires guest network isolation by default and reports unavailable isolation as a failure', async () => {
    const runCommand = vi.fn(async () => ({ exitCode: 1, stdout: '', stderr: 'unshare: operation not permitted' }));
    setVmBridge({ isolation: 'native-vm', isAvailable: async () => true, runCommand, getStatus: async () => ({ ready: true, message: '' }) });
    const result = await runSkillInVm('python3 script.py', '/workspace', 10);
    expect(runCommand).toHaveBeenCalledWith(expect.stringMatching(/^unshare --net -- sh -c /), '/workspace', 10, { network: false });
    expect(result.exitCode).toBe(1);
  });

  it('passes an approved network command only to the verified VM', async () => {
    const runCommand = vi.fn(async (_command: string, _cwd: string, _timeout: number) => ({ exitCode: 0, stdout: 'done', stderr: '' }));
    setVmBridge({ isolation: 'native-vm', isAvailable: async () => true, runCommand, getStatus: async () => ({ ready: true, message: '' }) });
    expect(await runSkillInVm('python3 download.py', '/workspace', 10, true)).toMatchObject({ tier: 'vm', exitCode: 0 });
    expect(runCommand).toHaveBeenCalledWith('python3 download.py', '/workspace', 10, { network: true });
  });
});
