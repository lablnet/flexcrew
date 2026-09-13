import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useTerminal, type TerminalController } from '../hooks/useTerminal.js';

/** Where the terminal is shown: the drawer under the chat, or a pane in the dock beside it. */
export interface TerminalPlacement {
  docked: boolean;
  /** Move the terminal into the dock. Absent where the chat has no dock. */
  dock?: () => void;
  /** Take the terminal out of the dock; it is a drawer again. */
  undock: () => void;
}

type TerminalContextValue = TerminalController & TerminalPlacement & { /** The open chat can have shell tabs (a Code chat with a folder). */ canOpenShell: boolean };
const TerminalContext = createContext<TerminalContextValue | null>(null);
const noop = () => undefined;

interface TerminalProviderProps {
  sessionName: string | undefined;
  canOpenShell?: boolean;
  docked?: boolean;
  onDock?: () => void;
  onUndock?: () => void;
  children: ReactNode;
}

/** One terminal controller for the open chat, shared by the Run button, the drawer and the docked pane. */
export function TerminalProvider({ sessionName, canOpenShell = false, docked = false, onDock, onUndock = noop, children }: TerminalProviderProps) {
  const terminal = useTerminal(sessionName);
  const value = useMemo(() => ({ ...terminal, canOpenShell, docked, dock: onDock, undock: onUndock }), [terminal, canOpenShell, docked, onDock, onUndock]);
  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

/** The terminal of the open chat, or null outside the provider (pages without a terminal). */
export function useTerminalController(): TerminalContextValue | null {
  return useContext(TerminalContext);
}
