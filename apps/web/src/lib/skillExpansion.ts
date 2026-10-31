import type { WebSkillEntry } from '../components/settings/WebSkillsSection.js';

const STORAGE_KEY = 'flexcrew.web.skills.v1';

export function getEnabledWebSkills(): WebSkillEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as WebSkillEntry[]).filter((s) => s.enabled);
  } catch {
    return [];
  }
}

/**
 * If the prompt mentions `@skill-slug` matching an enabled web skill, prepends the skill's
 * instructions so the model follows them cleanly.
 */
export function expandSkillMentions(text: string): string {
  const skills = getEnabledWebSkills();
  if (skills.length === 0 || !text.includes('@')) return text;
  const matched = skills.filter((s) => new RegExp(`(^|\\s)@${s.name}(\\b|$)`, 'i').test(text));
  if (matched.length === 0) return text;
  const header = matched.map((s) => `[Skill: ${s.name}]\n${s.instructions}`).join('\n\n');
  return `${header}\n\n---\n\n${text}`;
}
