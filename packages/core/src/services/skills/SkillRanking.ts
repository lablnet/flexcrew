import type { SkillMeta } from '../../types/skill.js';

const ROLE_DEFAULTS: Record<string, string[]> = {
  cowork: ['docx', 'xlsx', 'pdf', 'pptx', 'data-analysis', 'data-science', 'deep-research', 'email-drafter'],
  coding: ['code-review', 'bug-triage', 'test-writer', 'refactor-plan', 'security-best-practices', 'docx', 'xlsx'],
  chat: ['deep-research', 'research-report', 'docx', 'pdf', 'xlsx', 'study-guide'],
  design: ['canvas-design', 'brand-guidelines', 'theme-factory', 'image-gen'],
};
const STOPWORDS = new Set(['a', 'an', 'the', 'of', 'to', 'for', 'and', 'in', 'my', 'me', 'please', 'with', 'this', 'create', 'make']);

/** Exact mentions dominate keyword matches; role defaults break ties before alphabetical order. */
export function rankSkills(skills: SkillMeta[], role?: string, query = ''): SkillMeta[] {
  const terms = [...new Set(query.toLowerCase().split(/[^a-z0-9_-]+/).filter(term => term.length > 1 && !STOPWORDS.has(term)))];
  const defaults = ROLE_DEFAULTS[role ?? ''] ?? [];
  const score = (skill: SkillMeta) => {
    const name = skill.name.toLowerCase();
    const description = skill.description.toLowerCase();
    const index = defaults.indexOf(name);
    const base = index < 0 ? 0 : defaults.length - index;
    return base + terms.reduce((total, term) => total + (name === term ? 1000 : name.includes(term) ? 100 : 0) + (description.includes(term) ? 20 : 0), 0);
  };
  return [...skills].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
