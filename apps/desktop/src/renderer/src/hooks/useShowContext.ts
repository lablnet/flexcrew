import { useCallback } from 'react';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { CONTEXT_COMMAND } from '../lib/slashCommands.js';

/**
 * Runs `/context` for the open chat, as the context ring's click: the ring shows how full the
 * context is, the command shows what fills it. It goes through the chat's message queue, the same
 * path as typing the command, and waits for the chat to finish what it is doing.
 */
export function useShowContext(): { available: boolean; show: () => void } {
  const queue = useDesktopQueue();
  const available = !queue.waiting;
  const show = useCallback(() => { if (available) queue.submit(CONTEXT_COMMAND); }, [available, queue]);
  return { available, show };
}
