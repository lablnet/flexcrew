import { createAgent, type AgentInstance } from '../../agent/factory.js';
import { PluginHost } from '../../plugins/PluginHost.js';
import { McpHost } from '../mcp/host.js';
import { AgentConfig } from '../../types/core.js';

export interface BootstrappedAgent {
  agent: AgentInstance;
  pluginHost: PluginHost;
  mcpHost: McpHost;
}

export async function bootstrapAgent(config: AgentConfig): Promise<BootstrappedAgent> {
  const pluginHost = new PluginHost(config.projectRoot, config.pluginDirs || []);
  const mcpHost = new McpHost(config.projectRoot);
  const agent = createAgent(config);
  await pluginHost.initialLoad(agent);
  await mcpHost.initialLoad(agent);
  return { agent, pluginHost, mcpHost };
}

export async function reloadExtensions(
  agent: AgentInstance,
  pluginHost: PluginHost,
  mcpHost: McpHost
): Promise<string> {
  const pluginMsg = await pluginHost.reload(agent);
  const mcpMsg = await mcpHost.reload(agent);
  return `${pluginMsg}\n${mcpMsg}`;
}