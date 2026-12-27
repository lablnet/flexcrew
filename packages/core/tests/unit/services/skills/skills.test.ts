import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildFlexCrewGlobalSkill } from '../../../../src/services/skills/GlobalSkillBuilder.js';
import { buildSkillCatalogPrompt } from '../../../../src/services/skills/SkillCatalogPrompt.js';
import { parseSkillDocument } from '../../../../src/services/skills/SkillParser.js';
import { defaultBuiltinSkillsDir, SkillRegistry } from '../../../../src/services/skills/SkillRegistry.js';
import { listSkillResources, readSkillResource } from '../../../../src/services/skills/SkillResources.js';
import { ROLE_POLICIES } from '../../../../src/agent/roles.js';
import { ALL_TOOLS } from '../../../../src/tools/registry.js';
import type { AgentRole } from '../../../../src/types/agent.js';
import { linkOrSkip } from '../../support/links.js';

function writeSkill(dir: string, name: string, frontmatter: string, body = 'Body.'): string {
  const folder = path.join(dir, name);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'SKILL.md');
  fs.writeFileSync(file, `---\n${frontmatter}\n---\n\n${body}`);
  return file;
}

describe('parseSkillDocument', () => {
  it('parses scalars, inline lists, block lists and block scalars', () => {
    const doc = parseSkillDocument(
      [
        '---',
        'name: docx',
        'description: Create `.docx` files: render, then verify.',
        'agents: [Cowork, coding]',
        'requires:',
        '  - python-docx',
        '  - libreoffice',
        'runtime: python',
        'network: true',
        'allowed-tools: [run_skill_script]',
        '---',
        '# Body',
      ].join('\n'),
    );
    expect(doc.name).toBe('docx');
    expect(doc.description).toBe('Create `.docx` files: render, then verify.');
    expect(doc.agents).toEqual(['cowork', 'coding']);
    expect(doc.requires).toEqual(['python-docx', 'libreoffice']);
    expect(doc.runtime).toBe('python');
    expect(doc.network).toBe(true);
    expect(doc.allowedTools).toEqual(['run_skill_script']);
    expect(doc.body).toBe('# Body');
  });

  it('folds multi-line descriptions', () => {
    const doc = parseSkillDocument('---\ndescription: >\n  First part\n  second part\n---\nBody');
    expect(doc.description).toBe('First part second part');
  });

  it('degrades without frontmatter and rejects unknown runtimes', () => {
    expect(parseSkillDocument('# Title\nText').description).toBe('Title');
    expect(parseSkillDocument('---\nruntime: ruby\n---\nx').runtime).toBe('none');
  });
});

describe('SkillRegistry', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-registry-'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('lets higher tiers override lower ones and applies disabled list', () => {
    const builtin = path.join(root, 'builtin');
    const project = path.join(root, 'project');
    writeSkill(builtin, 'a', 'description: builtin a');
    writeSkill(builtin, 'b', 'description: builtin b');
    writeSkill(project, 'a', 'description: project a');

    const registry = new SkillRegistry({ builtinDir: builtin, projectDir: project, disabled: ['B'] });
    const skills = registry.listAll();
    expect(skills.map((s) => s.name)).toEqual(['a']);
    expect(skills[0].description).toBe('project a');
    expect(skills[0].source).toBe('project');
  });

  it('filters by agent role and searches by keyword', () => {
    const dir = path.join(root, 'skills');
    writeSkill(dir, 'word-doc', 'description: Make Word documents\nagents: [cowork]');
    writeSkill(dir, 'refactor', 'description: Plan a refactor');
    const registry = new SkillRegistry({ projectDir: dir });

    expect(registry.listForRole('chat').map((s) => s.name)).toEqual(['refactor']);
    expect(registry.listForRole('cowork').map((s) => s.name)).toEqual(['refactor', 'word-doc']);
    expect(registry.search('word', 'cowork')[0].name).toBe('word-doc');
    expect(registry.search('word', 'chat')).toEqual([]);
  });

  it('ships a valid built-in skill-creator', () => {
    const registry = new SkillRegistry({ builtinDir: defaultBuiltinSkillsDir() });
    const skill = registry.find('skill-creator');
    expect(skill?.source).toBe('builtin');
    expect(skill?.agents).toContain('cowork');
  });
});

describe('SkillResources', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-res-'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('lists and reads bundled files but blocks traversal and symlink escapes', (context) => {
    const file = writeSkill(root, 'demo', 'description: d');
    const skillDir = path.dirname(file);
    fs.mkdirSync(path.join(skillDir, 'references'));
    fs.writeFileSync(path.join(skillDir, 'references', 'a.md'), 'ref text');
    fs.writeFileSync(path.join(root, 'secret.txt'), 'secret');
    linkOrSkip(context, path.join(root, 'secret.txt'), path.join(skillDir, 'link.txt'));

    const skill = { name: 'demo', path: file, description: 'd' };
    expect(listSkillResources(skill)).toContain('references/a.md');
    expect(listSkillResources(skill)).not.toContain('SKILL.md');
    expect(readSkillResource(skill, 'references/a.md')).toMatchObject({ ok: true, content: 'ref text' });
    expect(readSkillResource(skill, '../secret.txt')).toMatchObject({ ok: false });
    expect(readSkillResource(skill, 'link.txt')).toMatchObject({ ok: false });
    expect(readSkillResource(skill, 'missing.md')).toMatchObject({ ok: false });
  });
});

describe('buildSkillCatalogPrompt', () => {
  it('is empty without skills and never includes bodies', () => {
    expect(buildSkillCatalogPrompt([])).toBe('');
    const prompt = buildSkillCatalogPrompt([{ name: 'x', path: '/x', description: 'Does x' }]);
    expect(prompt).toContain('- x: Does x');
    expect(prompt).toContain('use_skill');
  });

  it('truncates to the budget and points to search_skills', () => {
    const skills = Array.from({ length: 50 }, (_, i) => ({ name: `skill-${i}`, path: '/x', description: 'd'.repeat(100) }));
    const prompt = buildSkillCatalogPrompt(skills, 500);
    expect(prompt).toContain('search_skills');
    expect(prompt.split('\n').filter((l) => l.startsWith('- ')).length).toBeLessThan(50);
  });
});

describe('buildFlexCrewGlobalSkill', () => {
  const roles = Object.keys(ROLE_POLICIES) as AgentRole[];

  it('mentions every agent role for each active role', () => {
    for (const role of roles) {
      const text = buildFlexCrewGlobalSkill(role);
      for (const other of roles) expect(text).toContain(`- ${other}`);
      expect(text).toContain(`${role} (you)`);
    }
  });

  it('lists the real tool names of the active role and nothing it cannot use', () => {
    const coding = buildFlexCrewGlobalSkill('coding');
    expect(coding).toContain('`use_skill`');
    expect(coding).toContain('`text_search`');
    const chat = buildFlexCrewGlobalSkill('chat');
    expect(chat).not.toContain('`run_shell`');
    expect(chat).not.toContain('`edit_file`');
  });

  it('registers skill tools in the global registry', () => {
    const names = ALL_TOOLS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['use_skill', 'read_skill_resource', 'search_skills']));
  });
});

describe('skills prompt on small context windows', () => {
  it('recognises small windows only', async () => {
    const { isSmallContextWindow } = await import('../../../../src/services/skills/SkillCatalogPrompt.js');
    expect(isSmallContextWindow(32_768)).toBe(true);
    expect(isSmallContextWindow(128_000)).toBe(false);
    expect(isSmallContextWindow(0)).toBe(false);
  });

  it('drops the repeated tool list from the guide but keeps the skill rules', async () => {
    const { buildFlexCrewGlobalSkill } = await import('../../../../src/services/skills/GlobalSkillBuilder.js');
    const full = buildFlexCrewGlobalSkill('coding');
    const compact = buildFlexCrewGlobalSkill('coding', true);
    expect(compact.length).toBeLessThan(full.length);
    expect(compact).not.toContain('`read_file`');
    expect(compact).toContain('`use_skill`');
  });

  it('shortens the catalog to its compact budget and points at search_skills', async () => {
    const { COMPACT_CATALOG_CHAR_BUDGET } = await import('../../../../src/services/skills/SkillCatalogPrompt.js');
    const skills = Array.from({ length: 60 }, (_, i) => ({ name: `skill-${i}`, path: `/s${i}`, description: 'Does a fairly long and detailed thing for the user '.repeat(2) }));
    const prompt = buildSkillCatalogPrompt(skills, COMPACT_CATALOG_CHAR_BUDGET);
    expect(prompt.length).toBeLessThan(COMPACT_CATALOG_CHAR_BUDGET + 600);
    expect(prompt).toContain('search_skills');
  });
});
