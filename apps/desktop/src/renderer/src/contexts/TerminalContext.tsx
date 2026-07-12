import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useTerminal, type TerminalController } from '../hooks/useTerminal.js';

type TerminalContextValue = TerminalController & { /** The open chat can have shell tabs (a Code chat with a folder). */ canOpenShell: boolean };
const TerminalContext = createContext<TerminalContextValue | null>(null);

/** One terminal controller for the open chat, shared by the Run button and the drawer. */
export function TerminalProvider({ sessionName, canOpenShell = false, children }: { sessionName: string | undefined; canOpenShell?: boolean; children: ReactNode }) {
  const terminal = useTerminal(sessionName);
  const value = useMemo(() => ({ ...terminal, canOpenShell }), [terminal, canOpenShell]);
  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

/** The terminal of the open chat, or null outside the provider (pages without a terminal). */
export function useTerminalController(): TerminalContextValue | null {
  return useContext(TerminalContext);
}
