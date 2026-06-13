import { ROLE_POLICIES } from '../../agent/roles.js';
import type { AgentRole } from '../../types/agent.js';
import type { SkillMeta } from '../../types/skill.js';

export interface SkillAccess {
  canLoad: boolean;
  canExecute: boolean;
  label: string;
}

/** Capabilities come from host policy, never from a skill's requested allowed-tools. */
export function getSkillAccess(skill: SkillMeta, role?: string, tools?: { allowedTools?: string[]; disallowedTools?: string[] }): SkillAccess {
  const policy = ROLE_POLICIES[role as AgentRole];
  const permits = (scope: typeof tools, tool: string) => !scope?.disallowedTools?.includes(tool) && (!scope?.allowedTools || scope.allowedTools.includes(tool));
  // Host-specific restrictions can narrow the role policy, never widen it.
  const has = (tool: string) => permits(policy, tool) && permits(tools, tool);
  const canLoad = has('use_skill');
  const designated = !role || !skill.agents?.length || skill.agents.includes(role);
  const canExecute = canLoad && designated && has('run_skill_script');
  const label = !canLoad ? 'Unavailable in this mode' : canExecute ? 'Available' : 'Instructions only · scripts require Cowork or Build';
  return { canLoad, canExecute, label };
}

/** UI catalog and mention resolution share the same capability checks. */
export function skillInfoForRole(skills: SkillMeta[], role?: string, tools?: { allowedTools?: string[]; disallowedTools?: string[] }) {
  return skills.flatMap(skill => {
    const access = getSkillAccess(skill, role, tools);
    return access.canLoad ? [{ name: skill.name, description: skill.description, source: skill.source, accessLabel: access.label }] : [];
  });
}
