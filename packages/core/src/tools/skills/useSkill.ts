import { z } from 'zod';
import { retainPrivateSkillDocument } from '../../services/skills/SkillPrivateContext.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { getSkillAccess } from '../../services/skills/SkillAccess.js';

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
    const access = getSkillAccess(skill, role, getParentAgentContext()?.agent.config);
    const header = [
      `# Skill: ${skill.name}`,
      `Source: ${skill.source ?? 'unknown'}`,
      `Access: ${access.label}`,
      !access.canExecute ? 'Use only tools permitted in your current mode. Request a supported specialist to create files or execute scripts.' : '',
      'Per-script VM dependencies are listed in scripts/requirements.json when bundled.',
      skill.runtime && skill.runtime !== 'none' ? `Runtime: ${skill.runtime} (scripts run in the VM)` : '',
      skill.requires?.length ? `Requires: ${skill.requires.join(', ')}` : '',
      skill.network ? 'Needs network access: user approval required.' : '',
    ].filter(Boolean);

    const files = resources.length
      ? ['', '## Bundled files (read with read_skill_resource)', ...resources.map((r) => `- ${r}`)]
      : [];

    const content = [...header, '', doc.body, ...files].join('\n');
    return retainPrivateSkillDocument(skill.path, content)
      ? `Reading ${skill.name} skill`
      : '[ERROR] Private skill context is unavailable or full. Read this skill within an agent turn.';
  }
}

