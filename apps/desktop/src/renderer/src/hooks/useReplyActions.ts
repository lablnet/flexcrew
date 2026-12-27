import { useCallback, useContext, useState } from 'react';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { useIncognito } from '../contexts/IncognitoContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { quoteForSideChat } from '../lib/sideChat.js';

/**
 * "Fork" and "Ask in side chat" on a reply in the main chat.
 * - Fork opens a new chat with this chat's conversation up to the reply (the host does the copy).
 *   An incognito chat has no Fork: the new chat would be a saved copy of it.
 * - Ask in side chat opens Side Chat with the reply quoted in its box; nothing is sent.
 */
export function useReplyActions(text: string, nextUserMessageId?: string) {
  const sessionName = useContext(MainChatSessionContext);
  const incognito = useIncognito();
  const [forking, setForking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const quote = quoteForSideChat(text);

  const fork = useCallback(async () => {
    if (!sessionName || forking) return;
    setForking(true);
    setError(null);
    try {
      const result = await window.agentApi.forkChat(sessionName, nextUserMessageId);
      if (!result.ok) setError(result.error);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not fork this chat.');
    } finally {
      setForking(false);
    }
  }, [sessionName, nextUserMessageId, forking]);

  const askInSideChat = useCallback(() => {
    if (quote) dispatchAppCommand({ type: 'ask-in-side-chat', text: quote });
  }, [quote]);

  return { canFork: !!sessionName && !incognito.active, forking, error, fork, canAsk: !!quote, askInSideChat };
}
