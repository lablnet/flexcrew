import type { SkillRecord } from './types.js';

/**
 * If the prompt mentions `@skill-slug` matching an enabled Postgres skill, prepends the skill's
 * instructions so the model follows them cleanly.
 */
export function expandSkillMentions(text: string, skills: readonly SkillRecord[]): string {
  const enabled = skills.filter((s) => s.enabled);
  if (enabled.length === 0 || !text.includes('@')) return text;
  const matched = enabled.filter((s) => new RegExp(`(^|\\s)@${s.name}(\\b|$)`, 'i').test(text));
  if (matched.length === 0) return text;
  const header = matched.map((s) => `[Skill: ${s.name}]\n${s.instructions}`).join('\n\n');
  return `${header}\n\n---\n\n${text}`;
}
