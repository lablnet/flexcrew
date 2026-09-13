import { applyRolePolicy, inferRoleFromMode } from './roles.js';
import { buildSkillsPromptSection, buildSystemPrompt } from './prompt/builder.js';
import { createAgentGraph } from './graph/builder.js';
import type { AgentMode, AgentRole } from '../types/agent.js';
import type { AgentRuntime } from '../types/agent_runtime.js';

export { SWITCHABLE_MODES } from './switchableModes.js';

/**
 * Re-point a live agent at another mode: role policy, system prompt and graph.
 * Conversation history is kept, so the new agent continues the same dialogue.
 *
 * The compiled graph is replaced, so the new toolset applies from the agent's
 * next invocation rather than mid-turn.
 *
 * @param agent Agent to update in place
 * @param mode Target mode
 * @returns The role now active
 */
export function switchAgentMode(agent: AgentRuntime, mode: AgentMode): AgentRole {
  const role = inferRoleFromMode(mode);
  const merged = applyRolePolicy(role, { ...agent.config, agentMode: mode, role });

  Object.assign(agent.config, merged);
  agent.role = role;
  agent.agentMode = mode;

  const systemPrompt = buildSystemPrompt(agent);
  agent.context.setSystemPrompt(systemPrompt, buildSkillsPromptSection(agent));
  agent.setGraph(createAgentGraph(agent, systemPrompt));
  return role;
}
