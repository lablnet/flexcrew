import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractRubric, reviewRubric, RUBRIC_MAX_CHARS } from '../../../src/services/review/rubric.js';
import { reviewPrompt } from '../../../src/services/review/findings.js';

const BODY = '# Skill\n\nIntro\n\n## 6-Pillar Review Rubric\n\n### 1. Correctness\n- off by one\n\n### 2. Security\n- injection\n\n## Review Feedback Formatting\n- [BLOCKER] x\n';

describe('review rubric', () => {
  it('takes the rubric section up to the next level-2 heading, keeping its sub-headings', () => {
    const rubric = extractRubric(BODY);
    expect(rubric).toContain('### 1. Correctness');
    expect(rubric).toContain('- injection');
    expect(rubric).not.toContain('BLOCKER');
    expect(rubric).not.toContain('Intro');
  });

  it('has none without a rubric heading and is cut at a line end when too long', () => {
    expect(extractRubric('# Skill\n\nNothing here')).toBe('');
    const long = `## Rubric\n${Array.from({ length: 400 }, (_, i) => `- check number ${i}`).join('\n')}`;
    const cut = extractRubric(long);
    expect(cut.length).toBeLessThanOrEqual(RUBRIC_MAX_CHARS);
    expect(cut.endsWith('\n')).toBe(false);
    expect(cut.split('\n').every(line => /^- check number \d+$/.test(line))).toBe(true);
  });

  it('reads the built-in code-review skill, and a project skill of that name replaces it', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rubric-'));
    const agent = { config: { projectRoot: root } } as never;
    expect(reviewRubric(agent)).toContain('Correctness');
    fs.mkdirSync(path.join(root, '.flexcrew', 'skills', 'code-review'), { recursive: true });
    fs.writeFileSync(path.join(root, '.flexcrew', 'skills', 'code-review', 'SKILL.md'), '---\nname: code-review\ndescription: Mine\n---\n\n## My rubric\n- only check migrations\n');
    expect(reviewRubric(agent)).toBe('- only check migrations');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('is part of the review prompt as guidance that does not widen what is reported', () => {
    const prompt = reviewPrompt('diff', '- only check migrations');
    expect(prompt).toContain('- only check migrations');
    expect(prompt).toContain('still report only real defects');
  });
});
