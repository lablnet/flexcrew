import { useCallback, useEffect, useRef } from 'react';
import type { DesktopQueuedMessage } from '../lib/desktopQueue.js';

/**
 * "Add to this turn" for the open chat: hands a waiting message to the turn that is running and
 * reports when the agent has taken it. The queue keeps the message until then, so a turn that
 * ends first leaves it to be sent the normal way.
 *
 * @param onTaken Called with the id of each message the running turn took
 */
export function useSteering(onTaken: (id: string) => void): { steer: (message: DesktopQueuedMessage) => Promise<boolean>; unsteer: (message: DesktopQueuedMessage) => void } {
  const latest = useRef(onTaken);
  latest.current = onTaken;

  useEffect(() => window.agentApi.onSteered(event => {
    for (const id of event.ids) latest.current(id);
  }), []);

  const steer = useCallback((message: DesktopQueuedMessage) => window.agentApi.steerMessage(message.chatId, message.id, message.text, message.attachments.length ? [...message.attachments] : undefined), []);
  const unsteer = useCallback((message: DesktopQueuedMessage) => { void window.agentApi.withdrawSteer(message.chatId, message.id).catch(() => undefined); }, []);
  return { steer, unsteer };
}
