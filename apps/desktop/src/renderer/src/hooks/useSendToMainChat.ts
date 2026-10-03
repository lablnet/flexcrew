import { useCallback, useContext, useEffect, useState } from 'react';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { createSessionMemory } from '../lib/sessionMemory.js';
import { canHandOver, textForMainComposer } from '../lib/sideChat.js';

// Replies already sent, by the main chat they went to, so reopening Side Chat (which remounts the transcript)
// does not offer them again. The same words in another chat are a different reply and can still be sent there.
const sentReplies = createSessionMemory<true>();

/**
 * Sends a Side Chat reply to the main chat as a new message, through the main chat's queue (so it
 * waits while that chat is busy). It is the user's click that sends it, never the side agent, and
 * a reply that is a slash command is never offered (`canHandOver`).
 */
export function useSendToMainChat(reply: string) {
  const queue = useDesktopQueue();
  const text = textForMainComposer(reply);
  const mainChat = useContext(MainChatSessionContext);
  const wasSent = !!text && sentReplies.get(mainChat, text) === true;
  const [sent, setSent] = useState(wasSent);
  // The same view can come to show another chat's reply.
  useEffect(() => { setSent(wasSent); }, [wasSent]);
  const send = useCallback(() => {
    if (!text || sentReplies.get(mainChat, text) || !queue.submit(text)) return;
    sentReplies.set(mainChat, text, true);
    setSent(true);
  }, [queue, text, mainChat]);
  return { available: canHandOver(reply), sent, send };
}
