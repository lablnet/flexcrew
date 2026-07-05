import { createContext, useContext, type ReactNode } from 'react';
import { useTerminal, type TerminalController } from '../hooks/useTerminal.js';

const TerminalContext = createContext<TerminalController | null>(null);

/** One terminal controller for the open chat, shared by the Run button and the drawer. */
export function TerminalProvider({ sessionName, children }: { sessionName: string | undefined; children: ReactNode }) {
  const terminal = useTerminal(sessionName);
  return <TerminalContext.Provider value={terminal}>{children}</TerminalContext.Provider>;
}

/** The terminal of the open chat, or null outside the provider (pages without a terminal). */
export function useTerminalController(): TerminalController | null {
  return useContext(TerminalContext);
}
