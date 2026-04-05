import { useState } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { CommandRegistry } from '../../commands/base.js';
import { BUILTIN_COMMANDS } from '../../commands/index.js';
import { AgentConfig } from '../../types/core.js';

export function useAgentBootstrap(config: AgentConfig) {
  const [agent] = useState(() => new CodingAgent(config));
  const [commandRegistry] = useState(() => {
    const registry = new CommandRegistry();
    for (const cmd of BUILTIN_COMMANDS) {
      registry.register(cmd);
    }
    return registry;
  });

  return { agent, commandRegistry };
}