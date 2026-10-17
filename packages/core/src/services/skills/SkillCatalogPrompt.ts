import type { SkillMeta } from '../../types/skill.js';

/** Rough budget: ~4 chars/token, so 6000 chars ≈ 1.5k tokens of catalog per turn. */
const DEFAULT_CATALOG_CHAR_BUDGET = 6000;
const MAX_DESCRIPTION_CHARS = 160;

/** Models with a window below this get the compact skills prompt (a 32k local model spent 10% on skills). */
export const SMALL_CONTEXT_WINDOW_TOKENS = 65_536;
/** Catalog budget for those models, about 375 tokens; `search_skills` finds the rest. */
export const COMPACT_CATALOG_CHAR_BUDGET = 1500;

/** Whether a context window is small enough that the skills prompt should be compact. */
export function isSmallContextWindow(contextWindow: number): boolean {
  return contextWindow > 0 && contextWindow < SMALL_CONTEXT_WINDOW_TOKENS;
}

function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_DESCRIPTION_CHARS ? `${flat.slice(0, MAX_DESCRIPTION_CHARS - 1)}…` : flat;
}

/**
 * Compact skill catalog for the system prompt (progressive-disclosure stage 1).
 * Lists name + one-line description only. When the catalog exceeds the budget,
 * it lists as many skills as fit and points the model at `search_skills`.
 *
 * @param skills Skills visible to the active agent
 * @param charBudget Max characters spent on the list
 * @returns Prompt section, or an empty string when there are no skills
 */
export function buildSkillCatalogPrompt(
  skills: SkillMeta[],
  charBudget: number = DEFAULT_CATALOG_CHAR_BUDGET,
): string {
  if (skills.length === 0) return '';

  const lines: string[] = [];
  let used = 0;
  for (const skill of skills) {
    const line = `- ${skill.name}: ${oneLine(skill.description)}`;
    if (used + line.length > charBudget) break;
    lines.push(line);
    used += line.length + 1;
  }
  const omitted = skills.length - lines.length;

  const header = [
    '## Available skills',
    'Skills are specialised instructions loaded on demand. When a request matches a skill below,',
    'call `use_skill` with its name BEFORE doing the work, then follow it. Read bundled files with',
    '`read_skill_resource`. Do not guess a skill\'s contents from its description.',
  ];
  if (omitted > 0) {
    header.push(`${omitted} more skills are not listed; call \`search_skills\` to find them.`);
  }
  return [...header, '', ...lines].join('\n');
}

