import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { MessageQueueApi, MessageQueueHost } from './useMessageQueue.js';

// The context is shared by every host; each reads it back with its own attachment/context types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MessageQueueContext = createContext<MessageQueueApi<any, any> | null>(null);

export function MessageQueueProvider<A, C>({ value, children }: { value: MessageQueueApi<A, C>; children: ReactNode }) {
  return <MessageQueueContext.Provider value={value}>{children}</MessageQueueContext.Provider>;
}

/** The app-wide message queue. Composers send through it instead of calling the agent. */
export function useMessageQueueApi<A = unknown, C = unknown>(): MessageQueueApi<A, C> {
  const api = useContext(MessageQueueContext);
  if (!api) throw new Error('useMessageQueueApi must be used inside MessageQueueProvider.');
  return api;
}

/**
 * Registers a view's own sending rules for the chat it shows, for as long as it is mounted.
 * Pass a memoized host (or null while the view is not the active one).
 */
export function useMessageQueueHost<A = unknown, C = unknown>(host: MessageQueueHost<A, C> | null): void {
  const { registerHost } = useMessageQueueApi<A, C>();
  useEffect(() => (host ? registerHost(host) : undefined), [host, registerHost]);
}
