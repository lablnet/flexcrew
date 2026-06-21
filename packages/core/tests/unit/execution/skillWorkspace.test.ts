import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HypermachineManager } from '../../../src/execution/hypermachine/HypermachineManager.js';
import { createNativeHypermachineBridge } from '../../../src/execution/hypermachine/HypermachineBridge.js';
import { LinuxKvmDriver } from '../../../src/execution/hypermachine/LinuxKvmDriver.js';
import { MacVirtualizationDriver } from '../../../src/execution/hypermachine/MacVirtualizationDriver.js';
import { SkillRunner } from '../../../src/services/skills/SkillRunner.js';
import { runSkillInVm, withSkillVmWorkspace, withSkillVmDiagnostics } from '../../../src/services/skills/SkillVmExecutor.js';
import { setVmBridge } from '../../../src/services/bridge/vmBridge.js';
import { mapSkillArgument } from '../../../src/services/skills/SkillPaths.js';
import type { NativeHypervisorDriver, VmConfig, VmExecOptions, VmHealth } from '../../../src/types/hypermachine.js';

function transport() {
  let state: VmHealth['state'] = 'stopped';
  const driver = {
    backendName: 'virtualization.framework' as const,
    isSupported: () => true,
    getReadiness: () => ({ ready: true, sharedDirectories: true, message: 'Test guest transport' }),
    start: vi.fn(async (_config: VmConfig) => { state = 'running'; }),
    stop: vi.fn(async () => { state = 'stopped'; }),
    execute: vi.fn(async (_options: VmExecOptions) => ({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 })),
    getHealth: () => ({ state, backend: 'virtualization.framework' as const }),
  } satisfies NativeHypervisorDriver;
  return { driver, manager: new HypermachineManager(driver) };
}

describe('native skill workspace integration', () => {
  let root: string;
  let workspace: string;
  let skillRoot: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-workspace-'));
    workspace = path.join(root, 'workspace');
    skillRoot = path.join(root, 'bundle', 'docx');
    fs.mkdirSync(workspace);
    fs.mkdirSync(path.join(skillRoot, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(skillRoot, 'SKILL.md'), 'demo');
    fs.writeFileSync(path.join(skillRoot, 'scripts', 'run.py'), 'print(1)');
  });
  afterEach(() => { setVmBridge(null); fs.rmSync(root, { recursive: true, force: true }); });

  it('configures explicit RW workspace and RO bundle shares, and sends guest mount locations', async () => {
    const { driver, manager } = transport();
    const bridge = createNativeHypermachineBridge(manager);
    await bridge.withSkillWorkspace!(workspace, skillRoot, async paths => {
      expect(paths).toEqual({ workspaceRoot: '/mnt/flexcrew/workspace', skillRoot: '/mnt/flexcrew/skills/docx' });
      await bridge.runCommand('python3 scripts/run.py', paths.workspaceRoot, 10);
    });
    expect(driver.start).toHaveBeenCalledWith(expect.objectContaining({ sharedDirectories: [
      expect.objectContaining({ hostPath: fs.realpathSync(workspace), readOnly: false, guestPath: '/mnt/flexcrew/workspace' }),
      expect.objectContaining({ hostPath: fs.realpathSync(skillRoot), readOnly: true, guestPath: '/mnt/flexcrew/skills/docx' }),
    ] }));
    expect(driver.execute).toHaveBeenCalledWith(expect.objectContaining({ cwd: '/mnt/flexcrew/workspace', mounts: [
      { tag: 'flexcrew-workspace', guestPath: '/mnt/flexcrew/workspace', readOnly: false },
      { tag: 'flexcrew-skill', guestPath: '/mnt/flexcrew/skills/docx', readOnly: true },
    ] }));
  });

  it('runs diagnostics with no host shares, no network, and releases the VM after probing', async () => {
    const { driver, manager } = transport();
    setVmBridge(createNativeHypermachineBridge(manager));
    await withSkillVmDiagnostics(cwd => runSkillInVm('metadata-only-probe', cwd, 15));
    expect(driver.start).toHaveBeenCalledWith(expect.objectContaining({ sharedDirectories: [] }));
    expect(driver.execute).toHaveBeenCalledWith(expect.objectContaining({ cwd: '/tmp', mounts: [], cmd: expect.stringContaining('unshare --net') }));
    expect(driver.stop).toHaveBeenCalledOnce();
  });

  it('releases a diagnostic lease even if probing fails', async () => {
    const { driver, manager } = transport();
    setVmBridge(createNativeHypermachineBridge(manager));
    await expect(withSkillVmDiagnostics(async () => { throw new Error('probe failed'); })).rejects.toThrow('probe failed');
    expect(driver.stop).toHaveBeenCalledOnce();
  });

  it('shares only the selected skill and its helper directory, not unrelated sibling skills', async () => {
    const { driver, manager } = transport();
    const helpers = path.join(path.dirname(skillRoot), '_shared');
    fs.mkdirSync(helpers);
    fs.mkdirSync(path.join(path.dirname(skillRoot), 'unrelated'));
    await createNativeHypermachineBridge(manager).withSkillWorkspace!(workspace, skillRoot, async () => {});
    const shares = driver.start.mock.calls[0][0].sharedDirectories;
    expect(shares).toHaveLength(3);
    expect(shares).toContainEqual(expect.objectContaining({ hostPath: fs.realpathSync(helpers), readOnly: true, guestPath: '/mnt/flexcrew/skills/_shared' }));
    expect(shares.some(share => share.hostPath === fs.realpathSync(path.dirname(skillRoot)))).toBe(false);
  });

  it('keeps mounts stable across probing/execution while another workspace waits', async () => {
    const { driver, manager } = transport();
    const bridge = createNativeHypermachineBridge(manager);
    const other = path.join(root, 'other');
    fs.mkdirSync(other);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const first = bridge.withSkillWorkspace!(workspace, skillRoot, async paths => {
      await bridge.runCommand('probe', paths.workspaceRoot, 10);
      entered();
      await gate;
      await bridge.runCommand('script', paths.workspaceRoot, 10);
    });
    await started;
    const second = bridge.withSkillWorkspace!(other, skillRoot, async paths => bridge.runCommand('other-script', paths.workspaceRoot, 10));
    expect(driver.start).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([first, second]);
    expect(driver.execute.mock.calls.map(([options]) => options.cmd)).toEqual(['probe', 'script', 'other-script']);
    expect(driver.start).toHaveBeenCalledTimes(2);
    expect(driver.stop).toHaveBeenCalledTimes(2);
  });

  it('uses guest paths for script, cwd, env and absolute input arguments while collecting host artifacts', async () => {
    const { driver, manager } = transport();
    setVmBridge(createNativeHypermachineBridge(manager));
    const output = path.join(workspace, '.flexcrew', 'skill-runs', 'mapped');
    driver.execute.mockImplementation(async options => {
      if (options.cmd.includes('scripts/run.py')) fs.writeFileSync(path.join(output, 'result.md'), 'test artifact');
      return { exitCode: 0, stdout: '', stderr: '', durationMs: 1 };
    });
    const runner = new SkillRunner((command, cwd, timeout) => runSkillInVm(command, cwd, timeout), async () => false, () => 'mapped', withSkillVmWorkspace);
    const result = await runner.run({ skill: { name: 'demo', path: path.join(skillRoot, 'SKILL.md'), description: '' }, script: 'scripts/run.py', workspaceRoot: workspace, args: ['--input', path.join(workspace, 'input.txt')] });
    expect(result).toMatchObject({ ok: true, artifacts: [expect.objectContaining({ path: '.flexcrew/skill-runs/mapped/result.md' })] });
    const command = driver.execute.mock.calls[0][0];
    expect(command.cwd).toBe('/mnt/flexcrew/workspace');
    expect(command.cmd).toContain('/mnt/flexcrew/skills/docx/scripts/run.py');
    expect(command.cmd).toContain('/mnt/flexcrew/workspace/input.txt');
    expect(command.cmd).not.toContain(root);
  });

  it('maps complete path arguments without rewriting text containing host path substrings', () => {
    const host = { workspaceRoot: workspace, skillRoot };
    const guest = { workspaceRoot: '/workspace', skillRoot: '/skills/docx' };
    expect(mapSkillArgument(`--out=${workspace}/new.docx`, host, guest)).toBe('--out=/workspace/new.docx');
    expect(mapSkillArgument(`A document about ${workspace}/input.txt`, host, guest)).toBe(`A document about ${workspace}/input.txt`);
  });

  it('never advertises KVM as runnable just because the OS supports it', async () => {
    const driver = new LinuxKvmDriver();
    vi.spyOn(driver, 'isSupported').mockReturnValue(true);
    const manager = new HypermachineManager(driver);
    expect(manager.isAvailable()).toBe(false);
    expect(await createNativeHypermachineBridge(manager).getStatus()).toMatchObject({ ready: false, message: expect.stringContaining('Install a native local build') });
    await expect(manager.run({ cmd: 'echo test' })).rejects.toThrow('Install a native local build');
  });

  it('requires a command/mount capability descriptor instead of launching an unverified Mac runner', () => {
    const binary = path.join(root, 'runner');
    fs.writeFileSync(binary, 'test runner fixture');
    fs.chmodSync(binary, 0o755);
    const driver = new MacVirtualizationDriver(binary);
    vi.spyOn(driver, 'isSupported').mockReturnValue(true);
    expect(new HypermachineManager(driver).isAvailable()).toBe(false);
    fs.writeFileSync(`${binary}.capabilities.json`, JSON.stringify({ protocolVersion: 1, commandTransport: true, sharedDirectories: true }));
    // A capability marker alone is not a complete verified, bootable runtime.
    expect(driver.getReadiness()).toMatchObject({ ready: false, sharedDirectories: false });
  });

  it('rejects transports that cannot share directories before starting a skill VM', async () => {
    const { driver, manager } = transport();
    driver.getReadiness = () => ({ ready: true, sharedDirectories: false, message: 'Commands only' });
    await expect(createNativeHypermachineBridge(manager).withSkillWorkspace!(workspace, skillRoot, async () => {})).rejects.toThrow('workspace mounts');
    expect(driver.start).not.toHaveBeenCalled();
  });

  it('revokes shares and releases the lease when a skill fails', async () => {
    const { driver, manager } = transport();
    const bridge = createNativeHypermachineBridge(manager);
    await expect(bridge.withSkillWorkspace!(workspace, skillRoot, async () => { throw new Error('Script failed'); })).rejects.toThrow('Script failed');
    expect(driver.stop).toHaveBeenCalledOnce();
    await manager.run({ cmd: 'subsequent-command' });
    expect(driver.start.mock.calls[1][0].sharedDirectories).toEqual([]);
    expect(driver.execute.mock.calls[0][0].mounts).toEqual([]);
  });

  it('cleans up failed VM startup before allowing a subsequent workspace', async () => {
    const { driver, manager } = transport();
    const bridge = createNativeHypermachineBridge(manager);
    driver.start.mockRejectedValueOnce(new Error('Guest startup failed'));
    await expect(bridge.withSkillWorkspace!(workspace, skillRoot, async () => {})).rejects.toThrow('Guest startup failed');
    expect(driver.stop).toHaveBeenCalledOnce();
    await bridge.withSkillWorkspace!(workspace, skillRoot, paths => bridge.runCommand('retry', paths.workspaceRoot, 10));
    expect(driver.execute).toHaveBeenCalledOnce();
  });
});
