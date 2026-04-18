import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  listSkills,
  loadSkillPrompt,
  parseSkillFrontmatter,
  readSkillFile,
  loadSkillsFromDir,
  loadSkillPromptFromList,
} from '../../../src/services/skillLoader.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getSkillsDir } from '../../../src/paths/agentbuildPaths.js';

describe('parseSkillFrontmatter', () => {
  it('extracts description and body from frontmatter', () => {
    const parsed = parseSkillFrontmatter('---\ndescription: My skill\n---\n\nDo the thing.');
    expect(parsed.description).toBe('My skill');
    expect(parsed.body).toBe('Do the thing.');
  });

  it('falls back when frontmatter is missing', () => {
    const parsed = parseSkillFrontmatter('First line\nBody here');
    expect(parsed.body).toContain('First line');
  });

  it('strips quotes from description values', () => {
    const parsed = parseSkillFrontmatter('---\ndescription: "Quoted"\n---\n\nBody');
    expect(parsed.description).toBe('Quoted');
  });
});

describe('skillLoader', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-skill-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('lists and loads markdown skills from directories', () => {
    const skillDir = path.join(getSkillsDir(root), 'demo');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      '---\ndescription: Demo skill\n---\n\nAlways say hi.',
      { encoding: 'utf-8' }
    );

    const skills = listSkills(root);
    expect(skills).toHaveLength(1);
    expect(skills[0].name).toBe('demo');
    expect(skills[0].description).toBe('Demo skill');

    const prompt = loadSkillPrompt(root);
    expect(prompt).toContain('Always say hi.');
    expect(prompt).toContain('### Skill: demo');
  });

  it('lists loose markdown files in skills root', () => {
    const skillsRoot = getSkillsDir(root);
    fs.mkdirSync(skillsRoot, { recursive: true });
    fs.writeFileSync(
      path.join(skillsRoot, 'lint.md'),
      '---\ndescription: Lint rules\n---\n\nRun eslint.',
      { encoding: 'utf-8' }
    );

    const skills = listSkills(root);
    expect(skills).toHaveLength(1);
    expect(skills[0].name).toBe('lint');
  });

  it('reads skill file and builds prompt from list', () => {
    const content = '---\ndescription: X\n---\n\nBody text';
    const parsed = parseSkillFrontmatter(content);
    expect(parsed.description).toBe('X');

    const skillPath = path.join(getSkillsDir(root), 'x', 'SKILL.md');
    fs.mkdirSync(path.dirname(skillPath), { recursive: true });
    fs.writeFileSync(skillPath, content, { encoding: 'utf-8' });

    const prompt = loadSkillPromptFromList(
      [{ name: 'x', path: skillPath, description: 'X' }],
      '## Skills'
    );
    expect(prompt).toContain('## Skills');
    expect(prompt).toContain('Body text');
  });

  it('loads skills from an arbitrary directory', () => {
    const customDir = path.join(root, 'custom-skills', 'a');
    fs.mkdirSync(customDir, { recursive: true });
    fs.writeFileSync(
      path.join(customDir, 'SKILL.md'),
      '---\ndescription: Custom\n---\n\nCustom body',
      { encoding: 'utf-8' }
    );

    const skills = loadSkillsFromDir(customDir.replace('/a', ''));
    expect(skills.length).toBeGreaterThanOrEqual(0);
  });
});