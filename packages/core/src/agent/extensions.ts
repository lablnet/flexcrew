import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcp/manager.js';
import { AgentRuntime } from '../types/agent_runtime.js';
import { buildSkillsPromptSection, buildSystemPrompt } from './prompt/builder.js';
import { createAgentGraph } from './graph/builder.js';

/**
 * Hot-reload plugin tools and skill prompts without restarting the TUI.
 * Called by PluginHost on startup and via /reload-plugins.
 *
 * @param agent Agent runtime state
 * @param manager Plugin manager with freshly loaded extensions
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function applyExtensions(agent: AgentRuntime, manager: PluginManager): void {
  agent.pluginSkillPrompt = manager.getSkillPrompt();
  agent.pluginSkills = manager.getSkills();
  agent.extraTools = manager.getTools();
  rebuildAgentGraph(agent);
}

/**
 * Hot-reload MCP tools discovered from configured servers.
 * Called by McpHost on startup and via /reload-mcp.
 *
 * @param agent Agent runtime state
 * @param manager MCP manager with active connections
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function applyMcpTools(agent: AgentRuntime, manager: McpManager): void {
  agent.mcpTools = manager.getTools();
  rebuildAgentGraph(agent);
}

/**
 * Rebuild system prompt and LangGraph after extension changes.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
function rebuildAgentGraph(agent: AgentRuntime): void {
  // Rebuild system prompt with updated plugin skills
  const systemPrompt = buildSystemPrompt(agent);
  agent.context.setSystemPrompt(systemPrompt, buildSkillsPromptSection(agent));

  // Rebuild graph with updated plugin tools
  agent.setGraph(createAgentGraph(agent, systemPrompt));
}
