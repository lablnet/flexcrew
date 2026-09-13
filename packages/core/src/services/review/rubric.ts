/**
 * The review rubric of `/code-review`: the "rubric" section of the `code-review` skill, so a
 * project or user skill of that name changes what the review looks for. Pure text rules plus one
 * lookup; the result is only guidance in the review prompt, which still asks for real defects.
 */
import { getAgentSkillRegistry, type SkillAgentContext } from '../skills/agentSkills.js';

export const RUBRIC_MAX_CHARS = 2_000;
export const REVIEW_SKILL_NAME = 'code-review';

/** The part of a skill body that lists what to check: from the heading with "rubric" in it to the next level-2 heading. */
export function extractRubric(body: string): string {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex(line => /^##\s(?!#).*rubric/i.test(line));
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^##\s(?!#)/.test(line));
  const section = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  if (section.length <= RUBRIC_MAX_CHARS) return section;
  // Cut at a line end so the guidance never stops in the middle of a sentence.
  const cut = section.slice(0, RUBRIC_MAX_CHARS);
  return cut.slice(0, Math.max(cut.lastIndexOf('\n'), 0) || RUBRIC_MAX_CHARS).trim();
}

/** The rubric of the agent's `code-review` skill, or '' when there is none or it cannot be read. Never throws. */
export function reviewRubric(agent: SkillAgentContext): string {
  try {
    const registry = getAgentSkillRegistry(agent);
    const skill = registry.find(REVIEW_SKILL_NAME);
    const doc = skill ? registry.load(skill) : null;
    return doc ? extractRubric(doc.body) : '';
  } catch {
    return '';
  }
}
