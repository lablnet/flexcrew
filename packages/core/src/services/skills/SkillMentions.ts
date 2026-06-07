import type { SkillMeta } from '../../types/skill.js';

/** Only standalone mentions count; email addresses and partial names cannot activate skills. */
export function mentionedSkillNames(input: string, skills: Pick<SkillMeta, 'name'>[]): string[] {
  const available = new Map(skills.map(skill => [skill.name.toLowerCase(), skill.name]));
  const names = new Set<string>();
  for (const match of input.matchAll(/(?:^|\s)@([A-Za-z0-9_][A-Za-z0-9_:.-]*)(?=\s|$|[,;!?])/g)) {
    const name = available.get(match[1].toLowerCase());
    if (name) names.add(name);
  }
  return [...names];
}
