import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillRunner } from '../../../../src/services/skills/SkillRunner.js';
import { listWorkspaceArtifacts } from '../../../../src/services/skills/SkillArtifacts.js';
import { getSkillAccess, skillInfoForRole } from '../../../../src/services/skills/SkillAccess.js';
import { rankSkills } from '../../../../src/services/skills/SkillRanking.js';
import { mentionedSkillNames } from '../../../../src/services/skills/SkillMentions.js';
import { readScriptDependencies } from '../../../../src/services/skills/SkillDependencies.js';
import { readSkillResource } from '../../../../src/services/skills/SkillResources.js';
import { defaultBuiltinSkillsDir, SkillRegistry } from '../../../../src/services/skills/SkillRegistry.js';
import type { SkillMeta } from '../../../../src/types/skill.js';
import { linkOrSkip } from '../../support/links.js';

describe('skill execution and desktop discovery contract', () => {
  let root: string;
  let skill: SkillMeta;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-integration-'));
    fs.mkdirSync(path.join(root, 'demo', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'demo', 'SKILL.md'), 'demo');
    fs.writeFileSync(path.join(root, 'demo', 'scripts', 'render_demo.py'), 'print(1)');
    skill = { name: 'demo', path: path.join(root, 'demo', 'SKILL.md'), description: 'demo' };
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('publishes successful run artifacts and discovers conventional nested outputs', async () => {
    fs.mkdirSync(path.join(root, 'outputs', 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, 'outputs', 'reports', 'final.md'), 'report');
    const runner = new SkillRunner(async command => {
      const output = /FLEXCREW_OUTPUT_DIR='([^']+)'/.exec(command)![1];
      fs.writeFileSync(path.join(output, 'page-1.png'), 'png');
      return { exitCode: 0, stdout: '', stderr: '', tier: 'vm' };
    }, async () => false);
    const result = await runner.run({ skill, script: 'scripts/render_demo.py', workspaceRoot: root });
    expect(result.ok).toBe(true);
    const artifacts = listWorkspaceArtifacts(root);
    expect(artifacts).toHaveLength(2);
    expect(artifacts).toContainEqual(expect.objectContaining({ path: 'outputs/reports/final.md', purpose: 'final' }));
    expect(artifacts).toContainEqual(expect.objectContaining({ purpose: 'preview', mime: 'image/png' }));
  });

  it('never publishes files from failed or host-tier scripts', async () => {
    for (const [exitCode, tier] of [[1, 'vm'], [0, 'host']] as const) {
      const runner = new SkillRunner(async command => {
        const output = /FLEXCREW_OUTPUT_DIR='([^']+)'/.exec(command)![1];
        fs.writeFileSync(path.join(output, 'partial.docx'), 'partial');
        return { exitCode, stdout: '', stderr: 'failed', tier };
      }, async () => false);
      expect(await runner.run({ skill, script: 'scripts/render_demo.py', workspaceRoot: root })).toMatchObject({ ok: false });
    }
    expect(listWorkspaceArtifacts(root)).toEqual([]);
  });

  it('checks dependencies in the VM and stops before executing a script when missing', async () => {
    fs.writeFileSync(path.join(root, 'demo', 'scripts', 'requirements.json'), JSON.stringify({
      'scripts/render_demo.py': { python: ['openpyxl'], binaries: ['libreoffice|soffice'] },
    }));
    const execute = vi.fn(async () => ({ exitCode: 1, stdout: '', stderr: 'Missing VM dependencies: openpyxl', tier: 'vm' }));
    expect(await new SkillRunner(execute, async () => false).run({ skill, script: 'scripts/render_demo.py', workspaceRoot: root })).toMatchObject({ ok: false, error: expect.stringContaining('openpyxl') });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]).toBeDefined();
  });

  it('rejects symlinked files and ambiguous resource shorthand', (context) => {
    fs.mkdirSync(path.join(root, 'outputs'));
    linkOrSkip(context, skill.path, path.join(root, 'outputs', 'leak.md'));
    expect(listWorkspaceArtifacts(root)).toEqual([]);
    for (const dir of ['references', 'tasks']) {
      fs.mkdirSync(path.join(root, 'demo', dir));
      fs.writeFileSync(path.join(root, 'demo', dir, 'guide.md'), dir);
    }
    expect(readSkillResource(skill, 'guide.md')).toMatchObject({ ok: false, error: expect.stringContaining('Ambiguous') });
    expect(readSkillResource(skill, 'tasks/guide.md')).toMatchObject({ ok: true, content: 'tasks' });
  });
});

describe('skill availability and task selection', () => {
  const skill = { name: 'xlsx', path: '/xlsx/SKILL.md', description: 'Create Excel budget spreadsheets', agents: ['cowork', 'coding', 'chat', 'finance'] };
  it('separates reading from execution and preserves dedicated mode restrictions', () => {
    expect(getSkillAccess(skill, 'chat')).toMatchObject({ canLoad: true, canExecute: false });
    expect(getSkillAccess(skill, 'cowork')).toMatchObject({ canLoad: true, canExecute: true });
    expect(skillInfoForRole([skill], 'finance')).toEqual([]);
    expect(skillInfoForRole([skill], 'datahub')).toEqual([]);
    expect(getSkillAccess(skill, 'coding', { disallowedTools: ['run_skill_script'] }).canExecute).toBe(false);
    expect(getSkillAccess(skill, 'finance', { allowedTools: ['use_skill', 'run_skill_script'] }).canLoad).toBe(false);
  });

  it('matches standalone exact mentions including plugin namespaces, not emails or prefixes', () => {
    const skills = [skill, { ...skill, name: 'plugin:report' }];
    expect(mentionedSkillNames('mail@xlsx @xlsx-more @XLSX @xlsx @plugin:report', skills)).toEqual(['xlsx', 'plugin:report']);
  });

  it('surfaces task matches and role defaults ahead of alphabetical filler', () => {
    const skills = [{ ...skill, name: 'aaa', description: 'unrelated' }, skill, { ...skill, name: 'docx', description: 'Word proposals' }];
    expect(rankSkills(skills, 'cowork')[0].name).toBe('docx');
    expect(rankSkills(skills, 'cowork', 'Excel budget spreadsheet')[0].name).toBe('xlsx');
    expect(rankSkills(skills, 'coding', '@docx')[0].name).toBe('docx');
  });
});

describe('shipped skill quality', () => {
  const root = defaultBuiltinSkillsDir();
  const registry = new SkillRegistry({ builtinDir: root });
  it('has unique names, useful descriptions, valid resources and per-script dependency manifests', () => {
    const skills = registry.listAll();
    expect(skills.length).toBeGreaterThanOrEqual(104);
    for (const skill of skills) {
      expect(skill.name).toMatch(/^[a-z0-9-]+$/);
      expect(skill.description).not.toContain('Use when handling');
      const folder = path.dirname(skill.path);
      const scripts = path.join(folder, 'scripts');
      if (!fs.existsSync(scripts) || !fs.readdirSync(scripts).some(name => name.endsWith('.py'))) continue;
      expect(fs.existsSync(path.join(scripts, 'requirements.json'))).toBe(true);
      for (const name of fs.readdirSync(scripts).filter(name => name.endsWith('.py'))) {
        const manifest = JSON.parse(fs.readFileSync(path.join(scripts, 'requirements.json'), 'utf8'));
        expect(manifest[`scripts/${name}`]).toBeDefined();
        expect(() => readScriptDependencies(folder, `scripts/${name}`)).not.toThrow();
      }
    }
  });
});
