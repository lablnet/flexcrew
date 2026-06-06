import { z } from 'zod';

import { listSkillResources } from '../../services/skills/SkillResources.js';
import { CoreTool } from '../base.js';
import { describeMissingSkill, resolveSkillContext } from './searchSkills.js';

const schema = z.object({
  name: z.string().min(1).describe('Skill name exactly as listed in the catalog'),
});

/**
 * Activates a skill: returns its full instructions and the files bundled with it.
 * This is the "activation" stage of progressive disclosure.
 */
export class UseSkillTool extends CoreTool<typeof schema> {
  name = 'use_skill';
  description =
    'Load a skill\'s full instructions by name. Call this BEFORE starting a task that matches a skill in the catalog, then follow the returned instructions.';
  schema = schema;

  async _call({ name }: z.infer<typeof schema>): Promise<string> {
    const { registry, role } = resolveSkillContext(this.workspace.root);
    const skill = registry.find(name.trim());
    if (!skill) return describeMissingSkill(registry, name, role);

    const doc = registry.load(skill);
    if (!doc) return `[ERROR] Skill "${skill.name}" could not be read.`;

    const resources = listSkillResources(skill);
    const normalizedRole = role?.toLowerCase();
    const isSpecialistOnly =
      skill.agents?.length && normalizedRole && !skill.agents.includes(normalizedRole);

    const header = [
      `# Skill: ${skill.name}`,
      `Source: ${skill.source ?? 'unknown'}`,
      isSpecialistOnly
        ? `[NOTE: This skill is designated for ${skill.agents!.join(', ')}. Delegate or switch agents to run its automated scripts.]`
        : '',
      skill.runtime && skill.runtime !== 'none' ? `Runtime: ${skill.runtime} (scripts run in the VM)` : '',
      skill.requires?.length ? `Requires: ${skill.requires.join(', ')}` : '',
      skill.network ? 'Needs network access: user approval required.' : '',
    ].filter(Boolean);

    const files = resources.length
      ? ['', '## Bundled files (read with read_skill_resource)', ...resources.map((r) => `- ${r}`)]
      : [];

    return [...header, '', doc.body, ...files].join('\n');
  }
}

