import { useRef, useState } from 'react';
import { Check, ChevronDown, Code2, MessageSquare, SlidersHorizontal } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useDismissOnOutsideClick } from '../../hooks/useDismissOnOutsideClick.js';
import type { AgentTab } from '../../lib/navigation.js';

const options = [
  { id: 'chat', label: 'Chat', hint: 'Conversations', icon: MessageSquare },
  { id: 'cowork', label: 'Cowork', hint: 'Files and connected apps', icon: SlidersHorizontal },
  { id: 'code', label: 'Code', hint: 'Work inside a code workspace', icon: Code2 },
] as const;

interface ModeSelectProps {
  /** Label to show when a non-chat workspace (Design, Finance…) is open. */
  value: AgentTab | string;
  onChange: (tab: AgentTab) => void;
}

/** Title-style dropdown that switches between Chat, Cowork and Code. */
export function ModeSelect({ value, onChange }: ModeSelectProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(root, open, () => setOpen(false));
  const current = options.find(o => o.id === value);
  const label = current?.label ?? String(value).replace(/^./, c => c.toUpperCase());

  return (
    <div ref={root} className="relative min-w-0">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-1 text-lg font-semibold text-white transition hover:bg-white/[0.06]">
        <span className="truncate">{label}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-subtle transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Mode" className="absolute left-0 top-full z-50 m-0 mt-1 w-56 list-none rounded-xl border border-white/10 bg-surface-menu p-1 shadow-xl">
          {options.map(({ id, label: name, hint, icon: Icon }) => (
            <li key={id}>
              <button type="button" role="option" aria-selected={value === id} onClick={() => { setOpen(false); onChange(id); }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left transition hover:bg-white/[0.07]">
                <Icon className="h-4 w-4 shrink-0 text-subtle" />
                <span className="min-w-0 flex-1"><span className="block text-sm text-white">{name}</span><span className="block truncate text-xs text-subtle">{hint}</span></span>
                {value === id && <Check className="h-4 w-4 shrink-0 text-brand-lighter" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
