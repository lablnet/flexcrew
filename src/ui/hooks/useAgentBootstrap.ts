import { useState, useEffect, useCallback } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { AgentConfig } from '../../types/core.js';
import { setApprovalProjectRoot } from '../../services/approval.js';
import { PluginHost } from '../../plugins/PluginHost.js';
import { McpHost } from '../../services/mcp/host.js';
import { bootstrapAgent, reloadExtensions } from '../../services/bootstrap/agentBootstrap.js';

export function useAgentBootstrap(config: AgentConfig) {
  const [agent, setAgent] = useState<CodingAgent | null>(null);
  const [pluginHost, setPluginHost] = useState<PluginHost | null>(null);
  const [mcpHost, setMcpHost] = useState<McpHost | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let activeMcpHost: McpHost | null = null;

    async function start() {
      setReady(false);
      setApprovalProjectRoot(config.projectRoot);

      const boot = await bootstrapAgent(config);
      activeMcpHost = boot.mcpHost;

      if (cancelled) {
        await boot.mcpHost.shutdown();
        return;
      }

      setPluginHost(boot.pluginHost);
      setMcpHost(boot.mcpHost);
      setAgent(boot.agent);
      setReady(true);
    }

    void start();
    return () => {
      cancelled = true;
      void activeMcpHost?.shutdown();
    };
  }, [config]);

  const reloadPlugins = useCallback(async (): Promise<string> => {
    if (!pluginHost || !agent) {
      return '[red]Agent not ready.[/red]';
    }
    return pluginHost.reload(agent);
  }, [pluginHost, agent]);

  const reloadMcp = useCallback(async (): Promise<string> => {
    if (!mcpHost || !agent) {
      return '[red]Agent not ready.[/red]';
    }
    return mcpHost.reload(agent);
  }, [mcpHost, agent]);

  const reloadAllExtensions = useCallback(async (): Promise<string> => {
    if (!pluginHost || !mcpHost || !agent) {
      return '[red]Agent not ready.[/red]';
    }
    return reloadExtensions(agent, pluginHost, mcpHost);
  }, [pluginHost, mcpHost, agent]);

  return {
    agent,
    commandRegistry: pluginHost?.registry ?? null,
    pluginHost,
    mcpHost,
    ready,
    reloadPlugins,
    reloadMcp,
    reloadExtensions: reloadAllExtensions,
  };
}