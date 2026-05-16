import { getSystemPrompt } from '../../prompts/index.js';
import { loadSkillPrompt } from '../../services/skillLoader.js';
import { AgentRuntime } from '../../types/agent_runtime.js';

/**
 * Build system prompt for the agent.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns System prompt
 */
export function buildSystemPrompt(agent: AgentRuntime): string {
  if (agent.role === 'datahub' || agent.agentMode === 'datahub') {
    return agent.config.appendSystemPrompt || 'You are DataHub, a structured web data assistant.';
  }
  if (agent.role === 'finance' || agent.agentMode === 'finance') return agent.config.appendSystemPrompt || 'You are Finance, a cash analysis assistant.';
  // Get base system prompt
  const parts = [getSystemPrompt()];
  // Load skills
  const skills = loadSkillPrompt(agent.config.projectRoot);
  if (skills) parts.push(skills);
  // Load plugin skills (hot-reloaded via /reload-plugins)
  if (agent.pluginSkillPrompt) parts.push(agent.pluginSkillPrompt);
  // Append custom system prompt if provided
  if (agent.config.appendSystemPrompt) parts.push(agent.config.appendSystemPrompt);
  // Join all parts
  return parts.join('\n\n');
}
