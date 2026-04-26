import { useEffect, useMemo, useRef } from 'react';
import { Terminal } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { SlashCommandInfo } from '../../../../shared/types.js';

interface SlashCommandMenuProps {
  commands: SlashCommandInfo[];
  query: string;
  selectedIndex: number;
  onSelect: (command: SlashCommandInfo) => void;
  onHover: (index: number) => void;
}

function matchesCommand(cmd: SlashCommandInfo, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (cmd.name.startsWith(q)) return true;
  if (cmd.aliases.some((a) => a.startsWith(q))) return true;
  if (cmd.help.toLowerCase().includes(q)) return true;
  return false;
}

export function SlashCommandMenu({
  commands,
  query,
  selectedIndex,
  onSelect,
  onHover,
}: SlashCommandMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(
    () => commands.filter((cmd) => matchesCommand(cmd, query)),
    [commands, query]
  );

  useEffect(() => {
    const el = listRef.current?.querySelector('[data-selected="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, filtered.length]);

  if (filtered.length === 0) {
    return (
      <div className="slash-command-menu absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border border-white/10 bg-[#1a1a24] shadow-xl ring-1 ring-white/5">
        <p className="px-4 py-3 text-xs text-[#8b8b9a]">No matching commands</p>
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="slash-command-menu absolute bottom-full left-0 right-0 z-20 mb-2 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-[#1a1a24] shadow-xl ring-1 ring-white/5"
    >
      <div className="border-b border-white/[0.06] px-3 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8b8b9a]">
          Slash commands
        </p>
      </div>
      <ul className="py-1">
        {filtered.map((cmd, index) => {
          const selected = index === selectedIndex;
          const usage = cmd.usage ? ` ${cmd.usage}` : '';
          return (
            <li key={cmd.name}>
              <button
                type="button"
                data-selected={selected}
                className={cn(
                  'flex w-full items-start gap-3 px-3 py-2.5 text-left transition',
                  selected ? 'bg-[#6366f1]/15' : 'hover:bg-white/[0.04]'
                )}
                onMouseEnter={() => onHover(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(cmd);
                }}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#6366f1]/20 text-[#a5b4fc]">
                  <Terminal className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-mono text-sm font-medium text-white">
                      /{cmd.name}
                      {usage && (
                        <span className="font-normal text-[#8b8b9a]">{usage}</span>
                      )}
                    </span>
                    {cmd.aliases.length > 0 && (
                      <span className="text-[10px] text-[#8b8b9a]">
                        {cmd.aliases.map((a) => `/${a}`).join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-[#8b8b9a]">
                    {cmd.help}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}