import { useCallback } from 'react';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { COMPACT_COMMAND } from '../lib/slashCommands.js';

/**
 * Runs `/compact` for the open chat, as the context ring's click. It goes through the chat's
 * message queue, the same path as typing the command, and is unavailable while the chat is
 * working: compacting rewrites the conversation a running turn is still using.
 */
export function useCompactContext(): { available: boolean; compact: () => void } {
  const queue = useDesktopQueue();
  const available = !queue.waiting;
  const compact = useCallback(() => { if (available) queue.submit(COMPACT_COMMAND); }, [available, queue]);
  return { available, compact };
}
