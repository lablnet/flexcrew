import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { filterPaletteItems, groupPaletteItems, type PaletteItem } from '../../lib/commandPalette.js';

interface CommandPaletteProps {
  open: boolean;
  items: PaletteItem[];
  onClose: () => void;
}

/** Searchable launcher for navigation, settings and recent chats. Arrow keys move, Enter runs, Esc closes. */
export function CommandPalette({ open, items, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => filterPaletteItems(items, query).slice(0, 40), [items, query]);
  const groups = useMemo(() => groupPaletteItems(results), [results]);
  // Flat order matches the grouped render so arrow keys follow what's on screen.
  const flat = useMemo(() => groups.flatMap(g => g.items), [groups]);

  useEffect(() => { if (open) { setQuery(''); setActive(0); } }, [open]);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  if (!open) return null;
  const run = (item: PaletteItem | undefined) => { if (item) { onClose(); item.run(); } };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(flat[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  let index = -1;
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-scrim px-4 pt-[14vh]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={onKeyDown}
        className="animate-pop-in w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-surface-menu shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4">
          <Search className="h-4 w-4 shrink-0 text-subtle" />
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search chats, workspaces, settings and actions…"
            aria-label="Search commands" role="combobox" aria-expanded aria-controls="palette-list"
            className="w-full border-0 bg-transparent py-3.5 text-sm text-white outline-none placeholder:text-subtle-dim" />
        </div>
        <div id="palette-list" ref={listRef} role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {flat.length === 0 && <p className="m-0 px-3 py-8 text-center text-sm text-subtle">No results for “{query}”.</p>}
          {groups.map(group => (
            <div key={group.group} role="group" aria-label={group.group} className="mb-1">
              <p className="m-0 px-3 pb-1 pt-2 text-2xs font-medium text-subtle-dim">{group.group}</p>
              {group.items.map(item => {
                index += 1;
                const i = index;
                return (
                  <button key={item.id} type="button" role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => run(item)}
                    className={cn('flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 px-3 py-2 text-left text-sm transition',
                      i === active ? 'bg-white/[0.09] text-white' : 'bg-transparent text-subtle-light')}>
                    <span className="truncate">{item.title}</span>
                    {item.hint && <span className="shrink-0 text-xs text-subtle-dim">{item.hint}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-white/[0.08] px-4 py-2 text-2xs text-subtle-dim">
          <span>↑↓ navigate</span><span>↵ select</span><span>esc close</span>
        </div>
      </div>
    </div>
  );
}
