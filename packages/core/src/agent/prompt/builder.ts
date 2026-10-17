import { SKILL_CONFIDENTIALITY_POLICY } from '../../services/skills/SkillProtection.js';
import { getSystemPrompt } from '../../prompts/index.js';
import { buildFlexCrewGlobalSkill } from '../../services/skills/GlobalSkillBuilder.js';
import { COMPACT_CATALOG_CHAR_BUDGET, buildSkillCatalogPrompt, isSmallContextWindow } from '../../services/skills/SkillCatalogPrompt.js';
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
  // Base system prompt, then the skills section (guide and catalog).
  const parts = [getSystemPrompt(), ...skillsPromptParts(agent)];
  // Append custom system prompt if provided
  if (agent.config.appendSystemPrompt) parts.push(agent.config.appendSystemPrompt);
  // Join all parts
  return parts.join('\n\n');
}

/** Whether this agent's prompt carries no skills section (connector helpers, DataHub, Finance). */
function hasFixedPrompt(agent: AgentRuntime): boolean {
  return (
    isIntegrationConfig(agent.config) ||
    agent.role === 'datahub' || agent.agentMode === 'datahub' ||
    agent.role === 'finance' || agent.agentMode === 'finance'
  );
}

/** The always-on `flexcrew` guide plus the catalog (names and descriptions) for this agent's role. */
function skillsPromptParts(agent: AgentRuntime): string[] {
  // A small context window gets a shorter guide and catalog; skills still load through `use_skill`.
  const compact = isSmallContextWindow(agent.config.contextWindow);
  const parts = [buildFlexCrewGlobalSkill(agent.role, compact)];
  const catalog = buildSkillCatalogPrompt(
    rankSkills(getAgentSkillRegistry(agent).listForRole(agent.role), agent.role),
    compact ? COMPACT_CATALOG_CHAR_BUDGET : undefined,
  );
  if (catalog) parts.push(catalog);
  return parts;
}

/**
 * The skills section of `buildSystemPrompt(agent)`, exactly as it appears there, so `/context` can
 * report how much of the system prompt skills use. Empty for agents whose prompt has no skills.
 */
export function buildSkillsPromptSection(agent: AgentRuntime): string {
  return hasFixedPrompt(agent) ? '' : skillsPromptParts(agent).join('\n\n');
}
