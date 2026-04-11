import { useState, useEffect } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { CommandRegistry } from '../../commands/base.js';
import { BUILTIN_COMMANDS } from '../../commands/index.js';
import { AgentConfig } from '../../types/core.js';
import { setApprovalProjectRoot } from '../../services/approval.js';
import { PluginManager } from '../../plugins/PluginManager.js';

export function useAgentBootstrap(config: AgentConfig) {
  const [agent, setAgent] = useState<CodingAgent | null>(null);
  const [commandRegistry, setCommandRegistry] = useState<CommandRegistry | null>(null);
  const [pluginManager, setPluginManager] = useState<PluginManager | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setReady(false);
      setApprovalProjectRoot(config.projectRoot);

      const pm = new PluginManager(config.projectRoot);
      await pm.loadAll();

      const registry = new CommandRegistry();
      for (const cmd of BUILTIN_COMMANDS) {
        registry.register(cmd);
      }
      for (const cmd of pm.getCommands()) {
        registry.register(cmd);
      }

      const codingAgent = new CodingAgent(config, undefined, pm.getTools());

      if (cancelled) return;
      setPluginManager(pm);
      setCommandRegistry(registry);
      setAgent(codingAgent);
      setReady(true);
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [config]);

  return { agent, commandRegistry, pluginManager, ready };
}