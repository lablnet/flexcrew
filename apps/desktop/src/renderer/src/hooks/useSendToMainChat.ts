import { useCallback, useContext, useEffect, useState } from 'react';
import { MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { canHandOver, sentReplyKey, textForMainComposer } from '../lib/sideChat.js';

// Replies already sent, by main chat (`sentReplyKey`), so reopening Side Chat (which remounts the transcript) does not offer them again.
const sentReplies = new Set<string>();

/**
 * Sends a Side Chat reply to the main chat as a new message, through the main chat's queue (so it
 * waits while that chat is busy). It is the user's click that sends it, never the side agent, and
 * a reply that is a slash command is never offered (`canHandOver`).
 */
export function useSendToMainChat(reply: string) {
  const queue = useDesktopQueue();
  const text = textForMainComposer(reply);
  const key = text ? sentReplyKey(useContext(MainChatSessionContext), text) : null;
  const [sent, setSent] = useState(() => !!key && sentReplies.has(key));
  // The same view can come to show another chat's reply.
  useEffect(() => { setSent(!!key && sentReplies.has(key)); }, [key]);
  const send = useCallback(() => {
    if (!text || !key || sentReplies.has(key) || !queue.submit(text)) return;
    sentReplies.add(key);
    setSent(true);
  }, [queue, text, key]);
  return { available: canHandOver(reply), sent, send };
}
