import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { SlashCommandInfo } from '../../../shared/types.js';

interface SlashCommandMenuOptions {
  text: string;
  setText(value: string): void;
  commands: SlashCommandInfo[];
  focus(): void;
  baseKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void;
}

/** Own slash-command filtering and keyboard selection independently of composer layout. */
export function useSlashCommandMenu({ text, setText, commands, focus, baseKeyDown }: SlashCommandMenuOptions) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const showCommandMenu = text.startsWith('/') && !/\s/.test(text.slice(1));
  const commandQuery = showCommandMenu ? text.slice(1) : '';

  const filteredCommands = useMemo(() => {
    if (!showCommandMenu) return [];
    const q = commandQuery.toLowerCase();
    return commands.filter((cmd) => {
      if (!q) return true;
      if (cmd.name.startsWith(q)) return true;
      if (cmd.aliases.some((a) => a.startsWith(q))) return true;
      if (cmd.help.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [commands, showCommandMenu, commandQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [commandQuery]);

  const applyCommand = (cmd: SlashCommandInfo) => {
    setText(`/${cmd.name} `);
    setSelectedIndex(0);
    focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showCommandMenu && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const cmd = filteredCommands[selectedIndex] ?? filteredCommands[0];
        if (cmd) applyCommand(cmd);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setText('');
        return;
      }
    }
    baseKeyDown(e);
  };

  return { showCommandMenu, filteredCommands, selectedIndex, setSelectedIndex, applyCommand, onKeyDown };
}
