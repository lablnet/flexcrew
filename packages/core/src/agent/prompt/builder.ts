import { SKILL_CONFIDENTIALITY_POLICY } from '../../services/skills/SkillProtection.js';
import { getSystemPrompt } from '../../prompts/index.js';
import { buildFlexCrewGlobalSkill } from '../../services/skills/GlobalSkillBuilder.js';
import { buildSkillCatalogPrompt } from '../../services/skills/SkillCatalogPrompt.js';
import { getAgentSkillRegistry } from '../../services/skills/agentSkills.js';
import { rankSkills } from '../../services/skills/SkillRanking.js';
import { AgentRuntime } from '../../types/agent_runtime.js';
import { isIntegrationConfig, integrationPrompt } from '../../services/connectors/agentPolicy.js';

/**
 * Build system prompt for the agent.
 *
 * Skills use progressive disclosure: the prompt carries the always-on
 * `flexcrew` guide plus a compact catalog; skill bodies load through `use_skill`.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns System prompt
 */
export function buildSystemPrompt(agent: AgentRuntime): string {
  if (isIntegrationConfig(agent.config))
    return `${agent.config.appendSystemPrompt || integrationPrompt(agent.role)}\n\n${SKILL_CONFIDENTIALITY_POLICY}`;
  if (agent.role === 'datahub' || agent.agentMode === 'datahub') {
    return `${agent.config.appendSystemPrompt || 'You are DataHub, a structured web data assistant.'}\n\n${SKILL_CONFIDENTIALITY_POLICY}`;
  }
  if (agent.role === 'finance' || agent.agentMode === 'finance')
    return `${agent.config.appendSystemPrompt || 'You are Finance, a cash analysis assistant.'}\n\n${SKILL_CONFIDENTIALITY_POLICY}`;
  // Get base system prompt
  const parts = [getSystemPrompt(), buildFlexCrewGlobalSkill(agent.role)];
  // Skill catalog: names + descriptions only, filtered to this agent's role
  const catalog = buildSkillCatalogPrompt(
    rankSkills(getAgentSkillRegistry(agent).listForRole(agent.role), agent.role)
  );
  if (catalog) parts.push(catalog);
  // Append custom system prompt if provided
  if (agent.config.appendSystemPrompt) parts.push(agent.config.appendSystemPrompt);
  // Join all parts
  return parts.join('\n\n');
}
