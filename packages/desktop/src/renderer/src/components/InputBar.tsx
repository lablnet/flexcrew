import { useState, useRef, useEffect, useMemo, type KeyboardEvent } from 'react';
import { Send, Square } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { SlashCommandInfo } from '../../../shared/types.js';
import { SlashCommandMenu } from './SlashCommandMenu.js';

const PLACEHOLDER: Record<AgentMode, string> = {
  build: 'Ask to code, debug, test, or refactor…  Type / for commands',
  cowork: 'Ask for reports, spreadsheets, research, or file organization…  Type / for commands',
};

interface InputBarProps {
  agentMode: AgentMode;
  processing: boolean;
  commands: SlashCommandInfo[];
  onSend: (text: string) => void;
  onInterrupt: () => void;
}

export function InputBar({ agentMode, processing, commands, onSend, onInterrupt }: InputBarProps) {
  const [text, setText] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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

  useEffect(() => {
    if (!processing) textareaRef.current?.focus();
  }, [processing]);

  const applyCommand = (cmd: SlashCommandInfo) => {
    setText(`/${cmd.name} `);
    setSelectedIndex(0);
    textareaRef.current?.focus();
  };

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || processing) return;
    onSend(trimmed);
    setText('');
    setSelectedIndex(0);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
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
      if (e.key === 'Tab') {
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

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const onInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#12121a]/80 px-6 py-4 backdrop-blur-sm">
      <div
        className={cn(
          'relative mx-auto flex max-w-3xl items-end gap-3 rounded-2xl border border-white/[0.08] bg-[#1a1a24] px-4 py-3',
          'shadow-xl shadow-black/20 ring-1 ring-white/[0.04]',
          'transition-shadow focus-within:border-[#6366f1]/40 focus-within:ring-[#6366f1]/20'
        )}
      >
        {showCommandMenu && (
          <SlashCommandMenu
            commands={commands}
            query={commandQuery}
            selectedIndex={selectedIndex}
            onSelect={applyCommand}
            onHover={setSelectedIndex}
          />
        )}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onInput={onInput}
          placeholder={PLACEHOLDER[agentMode]}
          rows={1}
          disabled={processing}
          className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-relaxed text-white placeholder:text-[#8b8b9a]/60 focus:outline-none disabled:opacity-50"
        />
        {processing ? (
          <button
            type="button"
            onClick={onInterrupt}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400 transition hover:bg-red-500/30"
            title="Stop"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!text.trim()}
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition active:scale-95',
              text.trim()
                ? 'bg-[#6366f1] text-white hover:bg-[#818cf8]'
                : 'bg-white/[0.06] text-[#8b8b9a]'
            )}
            title="Send"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="mx-auto mt-2 max-w-3xl text-center text-[10px] text-[#8b8b9a]/50">
        Type <span className="font-mono text-[#8b8b9a]/70">/</span> for commands · Tab to autocomplete · Shift+Enter for new line
      </p>
    </div>
  );
}