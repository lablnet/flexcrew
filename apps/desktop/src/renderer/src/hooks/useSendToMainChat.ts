import { useCallback, useState } from 'react';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { canHandOver, textForMainComposer } from '../lib/sideChat.js';

// Replies already sent, so reopening Side Chat (which remounts the transcript) does not offer them again.
const sentReplies = new Set<string>();

/**
 * Sends a Side Chat reply to the main chat as a new message, through the main chat's queue (so it
 * waits while that chat is busy). It is the user's click that sends it, never the side agent, and
 * a reply that is a slash command is never offered (`canHandOver`).
 */
export function useSendToMainChat(reply: string) {
  const queue = useDesktopQueue();
  const text = textForMainComposer(reply);
  const [sent, setSent] = useState(() => !!text && sentReplies.has(text));
  const send = useCallback(() => {
    if (!text || sentReplies.has(text) || !queue.submit(text)) return;
    sentReplies.add(text);
    setSent(true);
  }, [queue, text]);
  return { available: canHandOver(reply), sent, send };
}
