import { useCallback, useEffect, useRef, useState } from 'react';
import { useChatHost } from '../contexts/ChatHostContext.js';
import { commandToRun, RUN_IDLE, runFailureMessage, type RunCommandState } from '../lib/runCommand.js';

/**
 * Run button of a command block. `command` is null when the block gets Copy only. A command is
 * started only by the user's click; a second click while it is starting does nothing.
 */
export function useRunCommand(language: string, code: string, resetMs = 1500) {
  const { runCommand } = useChatHost();
  const command = commandToRun(language, code, !!runCommand);
  const [state, setState] = useState<RunCommandState>(RUN_IDLE);
  const starting = useRef(false);
  const mounted = useRef(true);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  const run = useCallback(async () => {
    if (!command || !runCommand || starting.current) return;
    starting.current = true;
    window.clearTimeout(timer.current);
    setState({ phase: 'starting' });
    try {
      await runCommand(command);
      if (!mounted.current) return;
      setState({ phase: 'started' });
      timer.current = window.setTimeout(() => setState(RUN_IDLE), resetMs);
    } catch (error) {
      if (mounted.current) setState({ phase: 'failed', message: runFailureMessage(error) });
    } finally {
      starting.current = false;
    }
  }, [command, runCommand, resetMs]);

  return { command, state, run };
}
