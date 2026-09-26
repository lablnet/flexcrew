import { useCallback, useState } from 'react';
import { useMessageQueueApi } from '@flexcrew/ui';
import { textForMainComposer } from '../lib/sideChat.js';

/**
 * Sends a Side Chat reply to the main chat as a new message, through the main chat's queue (so it
 * waits while that chat is busy). It is the user's click that sends it, never the side agent.
 */
export function useSendToMainChat(reply: string) {
  const queue = useMessageQueueApi();
  const [sent, setSent] = useState(false);
  const text = textForMainComposer(reply);
  const send = useCallback(() => {
    if (text && queue.submit(text)) setSent(true);
  }, [queue, text]);
  return { available: !!text, sent, send };
}
