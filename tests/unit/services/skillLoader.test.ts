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
    const skillDir = path.join(root, '.agentbuild', 'skills', 'demo');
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
    const skillsRoot = path.join(root, '.agentbuild', 'skills');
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

  it('loads skills from arbitrary directories with namespace', () => {
    const pluginSkills = path.join(root, 'plugin-skills');
    const skillDir = path.join(pluginSkills, 'deploy');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      '---\ndescription: Deploy\n---\n\nShip it.',
      { encoding: 'utf-8' }
    );

    const skills = loadSkillsFromDir(pluginSkills, 'my-plugin');
    expect(skills[0].name).toBe('my-plugin:deploy');
    expect(readSkillFile(skills[0].path)?.body).toContain('Ship it.');
  });

  it('builds prompt from an in-memory skill list', () => {
    const skills = [{
      name: 'test',
      path: path.join(root, 'SKILL.md'),
      description: 'Test',
    }];
    fs.writeFileSync(skills[0].path, '---\ndescription: Test\n---\n\nBody text.', { encoding: 'utf-8' });

    const prompt = loadSkillPromptFromList(skills, '## Skills');
    expect(prompt).toContain('## Skills');
    expect(prompt).toContain('Body text.');
  });

  it('returns empty prompt when no skills exist', () => {
    expect(listSkills(root)).toEqual([]);
    expect(loadSkillPrompt(root)).toBe('');
    expect(loadSkillPromptFromList([], 'heading')).toBe('');
  });
});