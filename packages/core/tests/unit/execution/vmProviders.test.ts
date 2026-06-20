import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'child_process';
import { setFlexCrewSettingsResolver } from '../../../src/config/env.js';
import { nativeVmStatus, runInNativeVm } from '../../../src/execution/nativeVmExecutor.js';
import { getVmConfiguration } from '../../../src/execution/vmConfiguration.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';

vi.mock('child_process', () => ({ execFileSync: vi.fn(), execFile: vi.fn() }));
vi.mock('../../../src/execution/hypermachine/HypermachineManager.js', () => ({
  getHypermachine: () => ({ getReadiness: () => ({ ready: false, sharedDirectories: false, message: 'Native transport is missing.' }) }),
}));

describe('VM provider configuration and execution', () => {
  let settings: Record<string, string>;
  let workspace: string;
  beforeEach(() => {
    settings = {};
    setFlexCrewSettingsResolver(key => settings[key]);
    workspace = mkdtempSync(join(tmpdir(), 'flexcrew-vm-'));
    vi.mocked(execFileSync).mockReset();
    vi.mocked(execFileSync).mockReturnValue('ok');
  });
  afterEach(() => {
    setFlexCrewSettingsResolver(undefined);
    rmSync(workspace, { recursive: true, force: true });
  });

  it('defaults to native without silently choosing a container', () => {
    expect(getVmConfiguration().provider).toBe('native');
    expect(preferencesSchema.parse({}).vmProvider).toBe('native');
    expect(nativeVmStatus()).toMatchObject({ ready: false, backend: 'hypermachine', message: 'Native transport is missing.' });
    expect(execFileSync).not.toHaveBeenCalled();
  });

  it('reports a stopped Docker daemon offline and never falls back', () => {
    settings.VM_PROVIDER = 'docker';
    vi.mocked(execFileSync).mockImplementation(() => { throw new Error('Daemon stopped'); });
    expect(nativeVmStatus()).toMatchObject({ ready: false, backend: 'docker' });
    expect(runInNativeVm('touch file', { cwd: workspace, timeout: 2, tier: 'vm' }).tier).toBe('vm-unavailable');
    expect(vi.mocked(execFileSync).mock.calls.every(([binary]) => binary === 'docker')).toBe(true);
  });

  it('runs a configured image with only guest environment and fixed isolation flags', () => {
    settings.VM_PROVIDER = 'docker';
    settings.VM_DOCKER_IMAGE = 'example/tools:1';
    settings.VM_ENVIRONMENT = JSON.stringify(['EXAMPLE=value with spaces; $(echo injection)']);
    const result = runInNativeVm('printf hello', { cwd: workspace, timeout: 2, tier: 'vm' });
    expect(result).toMatchObject({ exitCode: 0, tier: 'vm-docker' });
    const [binary, args, options] = vi.mocked(execFileSync).mock.calls.at(-1)!;
    expect(binary).toBe('docker');
    expect(args).toEqual(expect.arrayContaining(['--rm', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--network', 'none', '--env', 'EXAMPLE=value with spaces; $(echo injection)', 'example/tools:1']));
    expect(args?.slice(-3)).toEqual(['sh', '-c', 'printf hello']);
    expect(options).not.toHaveProperty('env');
  });

  it('routes Lima through a named instance and the same isolated container policy', () => {
    settings.VM_PROVIDER = 'lima';
    settings.VM_LIMA_INSTANCE = 'my-vm';
    expect(nativeVmStatus()).toMatchObject({ ready: true, backend: 'lima' });
    runInNativeVm('pwd', { cwd: workspace, timeout: 2, tier: 'vm' });
    const [binary, args] = vi.mocked(execFileSync).mock.calls.at(-1)!;
    expect(binary).toBe('limactl');
    expect(args?.slice(0, 5)).toEqual(['shell', '--preserve-env=false', 'my-vm', 'docker', 'run']);
    expect(args).toEqual(expect.arrayContaining(['--network', 'none']));
  });

  it.each(['docker', 'lima'])('uses NAT only for explicitly approved %s operations', provider => {
    settings.VM_PROVIDER = provider;
    runInNativeVm('download', { cwd: workspace, timeout: 2, tier: 'vm', network: true });
    expect(vi.mocked(execFileSync).mock.calls.at(-1)![1]).toEqual(expect.arrayContaining(['--network', 'bridge']));
    runInNativeVm('offline', { cwd: workspace, timeout: 2, tier: 'vm' });
    expect(vi.mocked(execFileSync).mock.calls.at(-1)![1]).toEqual(expect.arrayContaining(['--network', 'none']));
  });

  it('forcibly removes a timed-out online container to revoke networking', () => {
    settings.VM_PROVIDER = 'docker';
    vi.mocked(execFileSync).mockImplementation((_binary, args) => {
      if (args?.[0] === 'run') throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT', signal: 'SIGTERM' });
      return '';
    });
    runInNativeVm('sleep 60', { cwd: workspace, timeout: 1, tier: 'vm', network: true });
    const calls = vi.mocked(execFileSync).mock.calls;
    const runArgs = calls.find(([, args]) => args?.[0] === 'run')![1]!;
    const name = runArgs[runArgs.indexOf('--name') + 1];
    expect(calls.at(-1)![1]).toEqual(['rm', '--force', name]);
  });

  it('rejects invalid provider, instance and guest environment values', () => {
    expect(preferencesSchema.safeParse({ vmProvider: 'host' }).success).toBe(false);
    expect(preferencesSchema.safeParse({ vmLimaInstance: '--help' }).success).toBe(false);
    expect(preferencesSchema.safeParse({ vmEnvironment: ['BAD-NAME=value'] }).success).toBe(false);
    settings.VM_ENVIRONMENT = 'invalid JSON';
    expect(nativeVmStatus()).toMatchObject({ ready: false, backend: 'none' });
    expect(execFileSync).not.toHaveBeenCalled();
  });

  it('uses fallbacks only when auto is explicitly selected', () => {
    settings.VM_PROVIDER = 'auto';
    expect(nativeVmStatus({ docker: () => false, lima: () => true })).toMatchObject({ ready: true, backend: 'lima' });
  });
});
