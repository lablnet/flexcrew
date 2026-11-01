import { describe, expect, it } from 'vitest';
import { expandSkillMentions } from './skillExpansion.js';
import type { SkillRecord } from './types.js';

function makeSkill(name: string, instructions: string, enabled = true): SkillRecord {
  return {
    id: `id-${name}`,
    name,
    description: '',
    instructions,
    enabled,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('expandSkillMentions', () => {
  it('prepends instructions for mentioned enabled skills (case-insensitive)', () => {
    const skills = [
      makeSkill('code-review', 'Check edge cases.'),
      makeSkill('disabled-skill', 'Should not appear.', false),
    ];
    const result = expandSkillMentions('Please run @Code-Review on this diff', skills);
    expect(result).toBe('[Skill: code-review]\nCheck edge cases.\n\n---\n\nPlease run @Code-Review on this diff');
  });

  it('ignores email-like mentions and partial slug prefixes', () => {
    const skills = [makeSkill('review', 'Review carefully.')];
    expect(expandSkillMentions('email user@review.com', skills)).toBe('email user@review.com');
    expect(expandSkillMentions('run @review-pr', skills)).toBe('run @review-pr');
    expect(expandSkillMentions('email user@review.com then @review!', skills)).toContain('[Skill: review]');
  });

  it('handles regex metacharacters in skill names safely without ReDoS', () => {
    const skills = [makeSkill('(a+)+$', 'Literal metacharacters.')];
    const result = expandSkillMentions('use @(a+)+$ now', skills);
    expect(result).toBe('[Skill: (a+)+$]\nLiteral metacharacters.\n\n---\n\nuse @(a+)+$ now');
  });
});
