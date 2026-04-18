import { useCallback } from 'react';
import { CodingAgent } from '@agentbuild/core/agent/CodingAgent.js';
import { CommandRegistry } from '@agentbuild/core/commands/base.js';
import { CommandContext } from '@agentbuild/core/types/commands.js';

export interface ConsoleUiApi {
  appendHistory: (block: string) => void;
  commandRegistry: CommandRegistry;
  setProcessing: (proc: boolean, status?: string) => void;
  rebuildHistory?: () => void;
  reloadPlugins?: () => Promise<string>;
  reloadMcp?: () => Promise<string>;
  reloadExtensions?: () => Promise<string>;
  setPlanMode: (
    text: string | null,
    onApprove?: () => void,
    onComment?: (comment: string) => void,
    onQuit?: () => void
  ) => void;
  collapseOldDiffBlocks?: () => void;
}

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