import { useCallback, useContext, useMemo } from 'react';
import type { NestedSessionCardData } from '@flexcrew/core/services/sessions/nestedSession.js';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { SessionActivityContext } from '../contexts/SessionActivityContext.js';
import { SessionTitlesContext } from '../contexts/SessionTitlesContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { nestedSessionView } from '../lib/nestedSession.js';

/**
 * A nested-chat card: its live state and the one thing it does, opening the chat. Opening goes
 * through the `open-chat` app command, which is what choosing the chat in the list does, and the
 * shell ignores a name that belongs to no chat. The card starts, stops and answers nothing.
 */
export function useNestedSessionCard(card: NestedSessionCardData) {
  const activity = useContext(SessionActivityContext);
  const titles = useContext(SessionTitlesContext);
  const openChat = useContext(MainChatSessionContext);
  const view = useMemo(
    () => nestedSessionView(card, { exists: titles.has(card.sessionName), openChat, activity, savedTitle: titles.titleFor(card.sessionName, '') }),
    [card, titles, openChat, activity],
  );
  const open = useCallback(() => { if (view.canOpen) dispatchAppCommand({ type: 'open-chat', chat: card.sessionName }); }, [view.canOpen, card.sessionName]);
  return { ...view, open };
}
