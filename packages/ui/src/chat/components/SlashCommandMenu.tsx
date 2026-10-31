import { useEffect, useRef } from 'react';
import { Terminal } from 'lucide-react';
import { cn } from '@lablnet/ui';

export interface SlashCommandItem {
  name: string;
  aliases: string[];
  usage?: string;
  help: string;
}

export interface SlashCommandMenuProps {
  commands: SlashCommandItem[];
  selectedIndex: number;
  onSelect: (command: SlashCommandItem) => void;
  onHover: (index: number) => void;
}

/** Autocomplete popover for `/command` input, shared by desktop and web. */
export function SlashCommandMenu({ commands, selectedIndex, onSelect, onHover }: SlashCommandMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector('[data-selected="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, commands.length]);

  if (commands.length === 0) {
    return (
      <div className="slash-command-menu absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border border-white/10 bg-surface-elevated shadow-xl ring-1 ring-white/5">
        <p className="px-4 py-3 text-xs text-subtle">No matching commands</p>
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="slash-command-menu absolute bottom-full left-0 right-0 z-20 mb-2 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-surface-elevated shadow-xl ring-1 ring-white/5"
    >
      <div className="border-b border-white/[0.06] px-3 py-2">
        <p className="m-0 text-2xs font-semibold uppercase tracking-wider text-subtle">Slash commands</p>
      </div>
      <ul className="m-0 list-none p-0 py-1">
        {commands.map((cmd, index) => {
          const selected = index === selectedIndex;
          const usage = cmd.usage ? ` ${cmd.usage}` : '';
          return (
            <li key={cmd.name}>
              <button
                type="button"
                data-selected={selected}
                className={cn(
                  'flex w-full cursor-pointer items-start gap-3 border-0 bg-transparent px-3 py-2.5 text-left transition',
                  selected ? 'bg-brand/15' : 'hover:bg-white/[0.04]',
                )}
                onMouseEnter={() => onHover(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(cmd);
                }}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand/20 text-brand-lighter">
                  <Terminal className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-mono text-sm font-medium text-white">
                      /{cmd.name}
                      {usage && <span className="font-normal text-subtle">{usage}</span>}
                    </span>
                    {cmd.aliases.length > 0 && (
                      <span className="text-2xs text-subtle">
                        {cmd.aliases.map((a) => `/${a}`).join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-subtle">{cmd.help}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
