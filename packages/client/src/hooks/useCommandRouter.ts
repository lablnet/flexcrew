import { useCallback } from 'react';
import { CodingAgent } from '@agentbuild/core/agent/CodingAgent.js';
import { CommandRegistry } from '@agentbuild/core/commands/base.js';
import { CommandContext } from '@agentbuild/core/types/commands.js';
import { ConsoleUiApi } from '../types/ui.js';

export type { ConsoleUiApi } from '../types/ui.js';

export function useCommandRouter(
  agent: CodingAgent | null,
  commandRegistry: CommandRegistry,
  uiApi: ConsoleUiApi
) {
  const handleCommand = useCallback(async (processedText: string): Promise<boolean> => {
    if (!agent) return false;
    const cmdCtx: CommandContext = {
      agent,
      ui: uiApi,
      args: [],
      rawInput: processedText,
      reloadPlugins: uiApi.reloadPlugins,
      reloadMcp: uiApi.reloadMcp,
      reloadExtensions: uiApi.reloadExtensions,
    };

    return commandRegistry.handle(processedText, cmdCtx);
  }, [agent, commandRegistry, uiApi]);

  return { handleCommand };
}