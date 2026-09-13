import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { terminalDisplayText, terminalTabStatus } from '../lib/terminal/terminalView.js';
import type { TerminalController } from './useTerminal.js';

/** View state of the drawer: the active tab, its text, the input line and scroll-to-end. */
export function useTerminalDrawer(terminal: TerminalController) {
  const { view } = terminal;
  const active = view.tabs.find(tab => tab.id === view.activeId) ?? null;
  const text = terminalDisplayText(active ? view.output[active.id] : '');
  const [line, setLine] = useState('');
  const outputRef = useRef<HTMLPreElement | null>(null);

  // Follow new output, like a terminal.
  useEffect(() => {
    const el = outputRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text, active?.id]);

  const submit = useCallback((event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const value = line;
    if (active.running) void terminal.sendInput(active.id, value);
    else if (value.trim()) void terminal.runInTab(active.id, value.trim());
    else return;
    setLine('');
  }, [active, line, terminal]);

  return {
    active,
    text,
    line,
    setLine,
    outputRef,
    submit,
    status: active ? terminalTabStatus(active) : '',
    // VM commands take no typed input while they run.
    inputDisabled: !active || (active.running && active.target === 'vm'),
    placeholder: !active ? '' : active.running
      ? active.target === 'vm' ? 'Running in the VM…' : 'Type input for the running command and press Enter'
      : 'Type a command and press Enter',
  };
}
