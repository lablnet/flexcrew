import { useEffect, useId, useRef, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger, useCombobox } from '@lablnet/ui';
import { Check, ChevronDown, Loader2, Search } from 'lucide-react';

export interface SearchableOption { value: string; label: string; description?: string; disabled?: boolean }

/** Searchable single select built on the existing popover/combobox primitives. */
export function SearchableSelect({ label, placeholder, value, options, disabled, loading, onSelect, open, onOpenChange }: {
  label: string; placeholder: string; value: string; options: SearchableOption[]; disabled?: boolean; loading?: boolean;
  onSelect: (value: string) => void; open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const combo = useCombobox<SearchableOption>();
  const expanded = open ?? combo.isOpen;
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [highlight, setHighlight] = useState(0);
  const query = combo.query.trim().toLowerCase();
  const filtered = options.filter(option => `${option.label} ${option.value} ${option.description ?? ''}`.toLowerCase().includes(query));
  const selected = options.find(option => option.value === value);
  const setOpen = (next: boolean) => {
    combo.setIsOpen(next); onOpenChange?.(next);
    if (!next) combo.setQuery('');
  };
  useEffect(() => {
    const selectedIndex = query ? -1 : filtered.findIndex(option => option.value === value && !option.disabled);
    setHighlight(selectedIndex >= 0 ? selectedIndex : Math.max(0, filtered.findIndex(option => !option.disabled)));
  }, [combo.query, expanded, value]);
  useEffect(() => {
    if (disabled) { combo.setIsOpen(false); combo.setQuery(''); onOpenChange?.(false); }
  }, [disabled]);
  useEffect(() => {
    document.getElementById(`${listId}-${highlight}`)?.scrollIntoView({ block: 'nearest' });
  }, [highlight, listId]);
  const choose = (option: SearchableOption) => {
    if (option.disabled || disabled) return;
    setOpen(false); onSelect(option.value);
  };
  const move = (direction: number) => {
    if (!filtered.length) return;
    for (let offset = 1; offset <= filtered.length; offset++) {
      const next = (highlight + offset * direction + filtered.length) % filtered.length;
      if (!filtered[next].disabled) { setHighlight(next); return; }
    }
  };
  return <Popover open={expanded && !disabled} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" role="combobox" aria-label={label} aria-expanded={expanded && !disabled} aria-controls={expanded ? listId : undefined} aria-haspopup="listbox"
        disabled={disabled} title={selected?.label ?? placeholder}
        onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); } }}
        className={`flex min-w-0 items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-xs text-subtle transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 ${label === 'Provider' || label === 'Effort' ? 'max-w-[120px]' : 'max-w-[190px]'}`}>
        <span className="truncate">{selected?.label ?? placeholder}</span>{loading ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      </button>
    </PopoverTrigger>
    <PopoverContent side="top" align="end" sideOffset={8} className="w-80 max-w-[90vw] !p-0 overflow-hidden rounded-xl border-white/10 bg-surface-elevated text-white shadow-2xl"
      onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}>
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5"><Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input ref={input} role="combobox" aria-label={`Search ${label === 'Provider' ? 'providers' : 'models'}`} aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={filtered[highlight] ? `${listId}-${highlight}` : undefined}
          value={combo.query} placeholder={`Search ${label.toLowerCase()}s…`} autoComplete="off" spellCheck={false}
          onChange={event => combo.setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1); }
            else if (event.key === 'Enter') { event.preventDefault(); if (filtered[highlight]) choose(filtered[highlight]); }
            else if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
          }} className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </div>
      <div id={listId} role="listbox" aria-label={`${label} options`} className="max-h-64 overflow-y-auto p-1.5">
        {!filtered.length && <p role="status" className="px-3 py-6 text-center text-xs text-muted-foreground">No {label.toLowerCase()}s found.</p>}
        {filtered.map((option, index) => <button key={option.value} id={`${listId}-${index}`} type="button" role="option" aria-selected={value === option.value} aria-disabled={!!option.disabled}
          tabIndex={-1} data-value={option.value} onMouseMove={() => setHighlight(index)} onClick={() => choose(option)}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${option.disabled ? 'cursor-not-allowed opacity-40' : index === highlight ? 'bg-indigo-500/15 text-indigo-200' : 'text-subtle hover:bg-white/5'}`}>
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{option.label}</p>{option.description && <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{option.description}</p>}</div>
          {value === option.value && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />}
        </button>)}
      </div>
    </PopoverContent>
  </Popover>;
}
