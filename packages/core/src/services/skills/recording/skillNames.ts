/** Skill name rules. No Node imports: the renderer checks a name while the user types it. */
export const SKILL_NAME_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const SKILL_NAME_MAX = 48;

/** Why `name` cannot be a skill name, or null when it can. */
export function validateSkillName(name: string): string | null {
  if (!name) return 'A skill needs a name.';
  if (name.length > SKILL_NAME_MAX) return `The name can have at most ${SKILL_NAME_MAX} characters.`;
  if (!SKILL_NAME_PATTERN.test(name)) return 'Use lowercase letters, digits and single dashes, starting with a letter (for example weekly-report).';
  return null;
}
