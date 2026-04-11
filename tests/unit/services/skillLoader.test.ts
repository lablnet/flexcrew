import { describe, it, expect } from 'vitest';
import { listSkills, loadSkillPrompt } from '../../../src/services/skillLoader.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('skillLoader', () => {
  it('lists and loads markdown skills', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-skill-'));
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

    const prompt = loadSkillPrompt(root);
    expect(prompt).toContain('Always say hi.');
  });
});