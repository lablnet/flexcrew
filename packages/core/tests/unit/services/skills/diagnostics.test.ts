import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillRegistry } from '../../../../src/services/skills/SkillRegistry.js';
import { SkillDiagnostics, type SkillDiagnosticRuntime } from '../../../../src/services/skills/SkillDiagnostics.js';
import { buildSkillDiagnosticProbe, parseSkillDiagnosticProbe } from '../../../../src/services/skills/SkillDiagnosticProbe.js';

const source = 'PRIVATE SOURCE MUST NEVER BE INCLUDED IN DIAGNOSTICS';
const access = { role: 'cowork' };
const installed = { python: { pandas: true }, binaries: { python3: true, libreoffice: false, soffice: false, pdftoppm: false } };

describe('skill diagnostics', () => {
  let root: string;
  let registry: SkillRegistry;
  let runtime: SkillDiagnosticRuntime;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-diagnostics-'));
    const folder = path.join(root, 'demo', 'scripts');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(root, 'demo', 'SKILL.md'), `---\nname: demo\ndescription: Analyze tabular data\nagents: [cowork, coding]\nruntime: python\n---\n${source}`);
    fs.writeFileSync(path.join(folder, 'analyze.py'), source);
    fs.writeFileSync(path.join(folder, 'render.py'), source);
    fs.writeFileSync(path.join(folder, 'requirements.json'), JSON.stringify({
      'scripts/analyze.py': { python: ['pandas'], binaries: [] },
      'scripts/render.py': { python: [], binaries: ['libreoffice|soffice'] },
    }));
    registry = new SkillRegistry({ builtinDir: root });
    runtime = {
      status: vi.fn(async () => ({ ready: true, message: 'Native guest available' })),
      withGuest: vi.fn(async action => action('/tmp')),
      execute: vi.fn(async () => ({ tier: 'vm', exitCode: 0, stdout: JSON.stringify(installed), stderr: '' })),
      now: () => new Date('2026-11-16T10:00:00Z'),
    };
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('does not start a VM, execute code or expose source when browsing the catalog and details', async () => {
    const service = new SkillDiagnostics(runtime);
    expect(service.catalog(registry, access)[0].status).toBe('not-checked');
    const report = await service.inspect(registry, 'demo', access);
    expect(report.status).toBe('not-checked');
    expect(report.checkedAt).toBeNull();
    expect(report.canCheck).toBe(true);
    expect(JSON.stringify(report)).not.toContain(source);
    expect(runtime.execute).not.toHaveBeenCalled();
    expect(runtime.withGuest).not.toHaveBeenCalled();
  });

  it('reports per-script readiness without treating one missing executable as a whole-skill failure', async () => {
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report.status).toBe('partial');
    expect(report.scripts.find(script => script.path.endsWith('analyze.py'))?.status).toBe('ready');
    expect(report.scripts.find(script => script.path.endsWith('render.py'))?.checks).toContainEqual(expect.objectContaining({ status: 'missing', label: 'Executable: libreoffice or soffice' }));
    expect(report.checkedAt).toBe('2026-11-16T10:00:00.000Z');
    expect(runtime.execute).toHaveBeenCalledWith(expect.any(String), '/tmp', 15);
    const command = vi.mocked(runtime.execute).mock.calls[0][0];
    expect(command).not.toContain(source);
    expect(command).not.toContain('scripts/analyze.py');
    expect(command).not.toContain('pip install');
  });

  it('marks the skill ready only when all operations satisfy their requirements', async () => {
    vi.mocked(runtime.execute).mockResolvedValue({ tier: 'vm', exitCode: 0, stdout: JSON.stringify({ ...installed, binaries: { ...installed.binaries, soffice: true } }), stderr: '' });
    expect((await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true)).status).toBe('ready');
  });

  it('shows a blocked runtime and leaves guest dependency checks unverified', async () => {
    vi.mocked(runtime.status).mockResolvedValue({ ready: false, message: 'Guest transport not implemented' });
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report.status).toBe('blocked');
    expect(report.checks).toContainEqual(expect.objectContaining({ id: 'vm', status: 'blocked', detail: 'Guest transport not implemented' }));
    expect(report.scripts.every(script => script.status === 'not-checked')).toBe(true);
    expect(runtime.withGuest).not.toHaveBeenCalled();
  });

  it('does not execute probes for instruction-only roles, dedicated modes, or external agent CLIs', async () => {
    const service = new SkillDiagnostics(runtime);
    expect((await service.inspect(registry, 'demo', { role: 'chat' }, true)).status).toBe('instructions-only');
    for (const context of [{ role: 'finance' }, { role: 'datahub' }, { ...access, externalAgent: true }]) {
      expect((await service.inspect(registry, 'demo', context, true)).status).toBe('blocked');
    }
    expect(runtime.status).not.toHaveBeenCalled();
    expect(runtime.withGuest).not.toHaveBeenCalled();
  });

  it('respects tool restrictions even when the selected role normally executes scripts', async () => {
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', { role: 'coding', tools: { disallowedTools: ['run_skill_script'] } }, true);
    expect(report.status).toBe('instructions-only');
    expect(report.checks.find(check => check.id === 'access')?.detail).toContain('current tool permissions');
    expect(runtime.withGuest).not.toHaveBeenCalled();
  });

  it('treats a skill with no executable scripts as instructions only, without requiring a VM', async () => {
    fs.rmSync(path.join(root, 'demo', 'scripts'), { recursive: true });
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report).toMatchObject({ status: 'instructions-only', canCheck: false, scripts: [] });
    expect(runtime.status).not.toHaveBeenCalled();
  });

  it('accepts a complete alternative group and does not require every optional dependency', async () => {
    fs.writeFileSync(path.join(root, 'demo', 'scripts', 'requirements.json'), JSON.stringify({
      'scripts/render.py': { python: [], binaries: [], anyOf: [{ python: [], binaries: ['pdftoppm'] }, { python: ['PyMuPDF'], binaries: [] }] },
    }));
    vi.mocked(runtime.execute).mockResolvedValue({ tier: 'vm', exitCode: 0, stdout: JSON.stringify({ ...installed, python: { PyMuPDF: true } }), stderr: '' });
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report.status).toBe('ready');
    expect(report.scripts.find(script => script.path.endsWith('render.py'))?.checks).toContainEqual(expect.objectContaining({ id: 'alternatives', status: 'passed' }));
  });

  it('fails closed on malformed manifests, without exposing their contents or invoking scripts', async () => {
    fs.writeFileSync(path.join(root, 'demo', 'scripts', 'requirements.json'), source);
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report.status).toBe('blocked');
    expect(report.canCheck).toBe(false);
    expect(JSON.stringify(report)).not.toContain(source);
    expect(runtime.execute).not.toHaveBeenCalled();
  });

  it('does not report a false success for host execution, nonzero exit, malformed output or VM startup failure', async () => {
    const service = new SkillDiagnostics(runtime);
    for (const result of [
      { tier: 'host', exitCode: 0, stdout: JSON.stringify(installed), stderr: source },
      { tier: 'vm', exitCode: 1, stdout: '', stderr: source },
      { tier: 'vm', exitCode: 0, stdout: source, stderr: '' },
    ]) {
      vi.mocked(runtime.execute).mockResolvedValue(result);
      const report = await service.inspect(registry, 'demo', access, true);
      expect(report.status).toBe('blocked');
      expect(report.checkedAt).toBeNull();
      expect(JSON.stringify(report)).not.toContain(source);
    }
    vi.mocked(runtime.withGuest).mockRejectedValue(new Error(source));
    expect((await service.inspect(registry, 'demo', access, true)).status).toBe('blocked');
  });

  it('keeps missing Python packages unverified when Python cannot run instead of marking them installed', async () => {
    vi.mocked(runtime.execute).mockResolvedValue({ tier: 'vm', exitCode: 0, stdout: JSON.stringify({ python: {}, binaries: { python3: false, libreoffice: false, soffice: false } }), stderr: '' });
    const report = await new SkillDiagnostics(runtime).inspect(registry, 'demo', access, true);
    expect(report.scripts.find(script => script.path.endsWith('analyze.py'))?.checks).toContainEqual(expect.objectContaining({ label: 'Python package: pandas', status: 'not-checked' }));
    expect(report.status).toBe('blocked');
  });

  it('rejects unknown names instead of accepting arbitrary file paths', async () => {
    await expect(new SkillDiagnostics(runtime).inspect(registry, '../../secret', access, true)).rejects.toThrow('no longer available');
    expect(runtime.withGuest).not.toHaveBeenCalled();
  });
});

describe('structured dependency probe', () => {
  it.skipIf(process.platform === 'win32')('can check the system interpreter using only a generated metadata probe', () => {
    // This test executes only the generated diagnostic command, never a skill or application command.
    const command = buildSkillDiagnosticProbe([{ python: ['flexcrew-package-that-does-not-exist'], binaries: ['sh'] }], ['python3']);
    const process = spawnSync('sh', ['-c', command], { encoding: 'utf8', timeout: 15000 });
    expect(process.status).toBe(0);
    expect(parseSkillDiagnosticProbe(process.stdout)).toMatchObject({ python: { 'flexcrew-package-that-does-not-exist': false }, binaries: { sh: true, python3: true } });
  });

  it.skipIf(process.platform === 'win32')('returns executable checks even when the guest lacks Python', () => {
    const command = buildSkillDiagnosticProbe([{ python: ['pandas'], binaries: ['sh'] }], ['sh']);
    const process = spawnSync('/bin/sh', ['-c', command], { env: { PATH: '/nonexistent' }, encoding: 'utf8', timeout: 15000 });
    expect(process.status).toBe(0);
    expect(parseSkillDiagnosticProbe(process.stdout)).toEqual({ python: {}, binaries: { python3: false, sh: false } });
  });

  it('rejects oversized and invalid structured guest responses', () => {
    expect(() => parseSkillDiagnosticProbe('x'.repeat(65537))).toThrow('limit');
    expect(() => parseSkillDiagnosticProbe('{"python":{},"binaries":{"python3":"yes"}}')).toThrow();
  });
});
