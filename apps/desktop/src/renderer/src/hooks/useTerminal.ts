import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyTerminalEvent,
  EMPTY_TERMINAL_VIEW,
  terminalViewFromSnapshot,
  type TerminalViewState,
} from '../lib/terminal/terminalView.js';

/**
 * The terminal of the chat that is open: tabs, output and the actions the drawer binds. The host
 * decides the chat, folder and target of every command; this hook only mirrors what it reports.
 */
export function useTerminal(sessionName: string | undefined) {
  const [view, setView] = useState<TerminalViewState>(EMPTY_TERMINAL_VIEW);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  activeRef.current = view.activeId;

  useEffect(() => {
    if (!sessionName) {
      setView(EMPTY_TERMINAL_VIEW);
      return;
    }
    let cancelled = false;
    // Show this chat at once (empty) so events arriving before the snapshot are not dropped.
    setView({ ...EMPTY_TERMINAL_VIEW, owner: sessionName });
    setError(null);
    const unsubscribe = window.agentApi.onTerminalEvent(event => setView(current => applyTerminalEvent(current, event)));
    void window.agentApi.terminalSnapshot().then(snapshot => {
      if (cancelled) return;
      setView(terminalViewFromSnapshot(sessionName, snapshot, activeRef.current));
      // A chat with no terminal tabs shows no drawer; one with tabs keeps the user's choice.
      if (snapshot.tabs.length === 0) setOpen(false);
    }).catch(() => { /* the drawer simply starts empty */ });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [sessionName]);

  const guard = useCallback(async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/, '') : 'The terminal could not do that.');
    }
  }, []);

  /** Start a command (the Run button). Rejects with the host's reason so the button can show it. */
  const run = useCallback(async (command: string) => {
    await window.agentApi.terminalRun(command);
    setError(null);
    setOpen(true);
  }, []);

  /** Open another shell tab (Code chats). */
  const openTab = useCallback(() => guard(async () => {
    await window.agentApi.terminalOpen();
    setOpen(true);
  }), [guard]);

  const select = useCallback((tabId: string) => setView(current => ({ ...current, activeId: tabId })), []);
  const sendInput = useCallback((tabId: string, text: string) => guard(() => window.agentApi.terminalInput(tabId, `${text}\n`)), [guard]);
  const runInTab = useCallback((tabId: string, command: string) => guard(() => window.agentApi.terminalRun(command, tabId)), [guard]);
  const stop = useCallback((tabId: string) => guard(() => window.agentApi.terminalStop(tabId)), [guard]);
  const closeTab = useCallback((tabId: string) => guard(() => window.agentApi.terminalCloseTab(tabId)), [guard]);

  return {
    view,
    open: open && view.tabs.length > 0,
    hasTabs: view.tabs.length > 0,
    error,
    run,
    openTab,
    select,
    sendInput,
    runInTab,
    stop,
    closeTab,
    show: useCallback(() => setOpen(true), []),
    hide: useCallback(() => setOpen(false), []),
    toggle: useCallback(() => setOpen(value => !value), []),
  };
}

export type TerminalController = ReturnType<typeof useTerminal>;
