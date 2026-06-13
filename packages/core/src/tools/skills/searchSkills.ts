import { z } from 'zod';

import { getParentAgentContext } from '../../agent/parentContext.js';
import { getAgentSkillRegistry, getRegistryForRoot } from '../../services/skills/agentSkills.js';
import type { SkillRegistry } from '../../services/skills/SkillRegistry.js';
import { CoreTool } from '../base.js';

/**
 * Resolve the registry and active role for the running tool call.
 * Uses the parent agent when present; otherwise the workspace root with no role filter.
 */
export function resolveSkillContext(workspaceRoot: string): { registry: SkillRegistry; role?: string } {
  const parent = getParentAgentContext();
  if (parent) return { registry: getAgentSkillRegistry(parent.agent), role: parent.role };
  return { registry: getRegistryForRoot(workspaceRoot) };
}

/** Shared by skill tools so each reports unknown/forbidden skills identically. */
export function describeMissingSkill(registry: SkillRegistry, name: string, role?: string): string {
  const hints = registry.search(name, role).slice(0, 5).map((s) => s.name);
  return hints.length
    ? `[ERROR] No skill named "${name}" is available to you. Similar: ${hints.join(', ')}.`
    : `[ERROR] No skill named "${name}" is available to you. Use search_skills to look for one.`;
}

const searchSchema = z.object({
  query: z.string().min(1).describe('Keywords describing the task, e.g. "word document redline"'),
});

/** Keyword search over skills that are not listed in the prompt catalog. */
export class SearchSkillsTool extends CoreTool<typeof searchSchema> {
  name = 'search_skills';
  description =
    'Search the skill library by keyword. Returns matching skill names and descriptions; load one with use_skill.';
  schema = searchSchema;

  async _call({ query }: z.infer<typeof searchSchema>): Promise<string> {
    const { registry, role } = resolveSkillContext(this.workspace.root);
    let matches = registry.search(query, role).slice(0, 15);
    const normalizedRole = role?.toLowerCase();

    // If no direct role matches were found, search the broader library to find skills requiring other agents
    if (matches.length === 0 && role) {
      matches = registry.search(query).slice(0, 15);
    }

    if (matches.length === 0) return `No skills matched "${query}".`;

    return matches
      .map((s) => {
        const roleNote =
          s.agents?.length && normalizedRole && !s.agents.includes(normalizedRole)
            ? ` [delegates to: ${s.agents.join(', ')}]`
            : '';
        return `- ${s.name} (${s.source ?? 'skill'}${roleNote}): ${s.description}`;
      })
      .join('\n');
  }
}

