import { createContext, type ReactNode } from 'react';

export interface MessageBranchingApi {
  /** True while the agent is working: editing and switching are paused. */
  busy: boolean;
  /** Sends an edited message. Resolves to an error message, or null when it was accepted. */
  edit: (messageId: string, text: string) => Promise<string | null>;
  /** Shows another version of an edited message. Resolves to an error message, or null on success. */
  switchVersion: (forkId: string, index: number) => Promise<string | null>;
}

/** Null where editing isn't offered (for example side chats): no Edit button or switcher is shown. */
export const MessageBranchingContext = createContext<MessageBranchingApi | null>(null);

export function MessageBranchingProvider({ value, children }: { value: MessageBranchingApi; children: ReactNode }) {
  return <MessageBranchingContext.Provider value={value}>{children}</MessageBranchingContext.Provider>;
}
