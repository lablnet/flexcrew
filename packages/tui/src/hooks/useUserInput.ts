import { useCallback } from 'react';
import { CodingAgent } from '@agentbuild/core/agent/CodingAgent.js';
import { useCommandRouter } from '@agentbuild/client/hooks/useCommandRouter.js';
import { ConsoleUiApi } from '@agentbuild/client/types/ui.js';

export function useUserInput(
  agent: CodingAgent | null,
  uiApi: ConsoleUiApi,
  appendHistory: (block: string) => void,
  persistInputHistory: (trimmed: string) => void,
  attachMentions: (text: string) => string,
  runAgentTurn: (processedText: string) => Promise<void>
) {
  const { handleCommand } = useCommandRouter(agent, uiApi.commandRegistry, uiApi);

  const handleUserInput = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    uiApi.collapseOldDiffBlocks?.();
    appendHistory(`[primary]›[/primary] ${trimmed}`);
    const processedText = attachMentions(trimmed);
    persistInputHistory(trimmed);

    const handled = await handleCommand(processedText);
    if (handled) return;

    await runAgentTurn(processedText);
  }, [appendHistory, attachMentions, persistInputHistory, handleCommand, runAgentTurn]);

  const handleShortcut = useCallback((shortcut: string) => {
    if (shortcut === 'load') {
      appendHistory('[yellow]Shortcuts:[/yellow] Use /load <file> to attach a file.');
    } else if (shortcut === 'help') {
      handleUserInput('/help');
    }
  }, [appendHistory, handleUserInput]);

  return { handleUserInput, handleShortcut };
}