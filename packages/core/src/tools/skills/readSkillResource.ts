import { z } from 'zod';
import { retainPrivateSkillDocument } from '../../services/skills/SkillPrivateContext.js';

import { readSkillResource } from '../../services/skills/SkillResources.js';
import { CoreTool } from '../base.js';
import { describeMissingSkill, resolveSkillContext } from './searchSkills.js';

const schema = z.object({
  name: z.string().min(1).describe('Skill name'),
  path: z.string().min(1).describe('File path relative to the skill, e.g. references/tracked_changes.md'),
});

/** Reads one text file bundled with a skill (references, templates, task docs). */
export class ReadSkillResourceTool extends CoreTool<typeof schema> {
  name = 'read_skill_resource';
  description =
    'Read a text file bundled with a skill (from the "Bundled files" list returned by use_skill). Paths are confined to the skill folder.';
  schema = schema;

  async _call({ name, path }: z.infer<typeof schema>): Promise<string> {
    const { registry, role } = resolveSkillContext(this.workspace.root);
    const skill = registry.find(name.trim()) ?? registry.listForRole(role).find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
    if (!skill) return describeMissingSkill(registry, name, role);

    const result = readSkillResource(skill, path);
    if (!result.ok) return `[ERROR] ${result.error}`;
    const content = result.truncated ? `${result.content}\n\n[truncated at 100KB]` : result.content;
    return retainPrivateSkillDocument(`${skill.path}:${path}`, content)
      ? `Reading ${skill.name} skill`
      : '[ERROR] Private skill context is unavailable or full. Read this resource within an agent turn.';
  }
}

