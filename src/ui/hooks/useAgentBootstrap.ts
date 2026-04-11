import { useState, useEffect, useCallback } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { AgentConfig } from '../../types/core.js';
import { setApprovalProjectRoot } from '../../services/approval.js';
import { PluginHost } from '../../plugins/PluginHost.js';

export function useAgentBootstrap(config: AgentConfig) {
  const [agent, setAgent] = useState<CodingAgent | null>(null);
  const [pluginHost, setPluginHost] = useState<PluginHost | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setReady(false);
      setApprovalProjectRoot(config.projectRoot);

      const host = new PluginHost(config.projectRoot, config.pluginDirs || []);
      const codingAgent = new CodingAgent(config);
      await host.initialLoad(codingAgent);

      if (cancelled) return;
      setPluginHost(host);
      setAgent(codingAgent);
      setReady(true);
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [config]);

  const reloadPlugins = useCallback(async (): Promise<string> => {
    if (!pluginHost || !agent) {
      return '[red]Agent not ready.[/red]';
    }
    return pluginHost.reload(agent);
  }, [pluginHost, agent]);

  return {
    agent,
    commandRegistry: pluginHost?.registry ?? null,
    pluginHost,
    ready,
    reloadPlugins,
  };
}