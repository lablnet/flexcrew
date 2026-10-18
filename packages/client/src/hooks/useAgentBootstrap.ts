import { useState, useEffect, useCallback } from 'react';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import { AgentConfig } from '@flexcrew/core/types/core.js';
import { setApprovalProjectRoot } from '@flexcrew/core/services/agent/approval.js';
import { PluginHost } from '@flexcrew/core/plugins/PluginHost.js';
import { McpHost } from '@flexcrew/core/services/mcp/host.js';
import { bootstrapAgent, reloadExtensions } from '@flexcrew/core/services/bootstrap/agentBootstrap.js';

export function useAgentBootstrap(config: AgentConfig) {
  const [agent, setAgent] = useState<AgentInstance | null>(null);
  const [pluginHost, setPluginHost] = useState<PluginHost | null>(null);
  const [mcpHost, setMcpHost] = useState<McpHost | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let activeMcpHost: McpHost | null = null;

    async function start() {
      setReady(false);
      setError(null);
      setAgent(null);
      setPluginHost(null);
      setMcpHost(null);
      setApprovalProjectRoot(config.projectRoot);

      try {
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
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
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
    error,
    reloadPlugins,
    reloadMcp,
    reloadExtensions: reloadAllExtensions,
  };
}