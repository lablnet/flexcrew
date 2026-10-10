import { useCallback, useContext } from 'react';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { chooseSubagent } from '../lib/subagentSelection.js';

/** Opens the Specialists pane beside the chat on one specialist. */
export function useOpenSubagent(): (id: string) => void {
  const session = useContext(MainChatSessionContext);
  return useCallback((id: string) => {
    if (session) chooseSubagent(session, id);
    dispatchAppCommand({ type: 'open-pane', pane: 'subagent' });
  }, [session]);
}
