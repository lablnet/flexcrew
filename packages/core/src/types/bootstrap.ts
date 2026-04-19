import type { PluginHost } from '../plugins/PluginHost.js';
import type { McpHost } from '../services/mcp/host.js';
import { AgentInstance } from './agent_instance.js';

export interface BootstrappedAgent {
  agent: AgentInstance;
  pluginHost: PluginHost;
  mcpHost: McpHost;
}