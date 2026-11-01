import type { SkillRecord } from './types.js';

const SLUG_CHAR = /[a-z0-9_-]/;
const WHITESPACE_CHAR = /\s/;

/**
 * Checks whether `lowerText` contains a standalone `@<name>` mention without constructing a
 * dynamic RegExp from user-controlled skill names.
 */
function hasSkillMention(lowerText: string, name: string): boolean {
  const slug = name.trim().toLowerCase();
  if (!slug) return false;
  const needle = `@${slug}`;
  let index = lowerText.indexOf(needle);
  while (index !== -1) {
    const beforeOk = index === 0 || WHITESPACE_CHAR.test(lowerText[index - 1]);
    const end = index + needle.length;
    const afterOk = end === lowerText.length || !SLUG_CHAR.test(lowerText[end]);
    if (beforeOk && afterOk) return true;
    index = lowerText.indexOf(needle, index + 1);
  }
  return false;
}

/**
 * If the prompt mentions `@skill-slug` matching an enabled Postgres skill, prepends the skill's
 * instructions so the model follows them cleanly.
 */
export function expandSkillMentions(text: string, skills: readonly SkillRecord[]): string {
  const enabled = skills.filter((s) => s.enabled);
  if (enabled.length === 0 || !text.includes('@')) return text;
  const lowerText = text.toLowerCase();
  const matched = enabled.filter((s) => hasSkillMention(lowerText, s.name));
  if (matched.length === 0) return text;
  const header = matched.map((s) => `[Skill: ${s.name}]\n${s.instructions}`).join('\n\n');
  return `${header}\n\n---\n\n${text}`;
}
