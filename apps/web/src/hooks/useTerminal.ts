import { useCallback, useState } from 'react';
import type { ExecResult } from '../lib/types.js';

export interface TerminalEntry { id: number; command: string; result: ExecResult | null }

/** Command history for the workspace terminal. */
export function useTerminal(run: (command: string) => Promise<ExecResult | null>) {
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [command, setCommand] = useState('');

  const submit = useCallback(async () => {
    const text = command.trim();
    if (!text) return;
    setCommand('');
    const id = Date.now();
    const result = await run(text);
    setEntries((previous) => [...previous, { id, command: text, result }]);
  }, [command, run]);

  return { entries, command, setCommand, submit, clear: () => setEntries([]) };
}
