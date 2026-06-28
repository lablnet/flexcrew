import { ChevronDown, Settings2 } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useDisclosure } from '../../hooks/useDisclosure.js';
import type { CallEngineOption, StatusDotTone } from '../../lib/voice/callView.js';
import { ModelPicker } from '../settings/ModelPicker.js';

export interface CallEngineMenuProps {
  badgeLabel: string;
  statusDot: StatusDotTone;
  options: CallEngineOption[];
  modelPickerDisabled: boolean;
  onSelect: (option: CallEngineOption) => void;
  /** Ends the call and opens Settings → Voice. */
  onOpenSettings: () => void;
}

const STATUS_DOT: Record<StatusDotTone, string> = {
  error: 'bg-rose-400',
  connecting: 'bg-amber-400 animate-pulse',
  live: 'bg-emerald-400 animate-pulse',
};

/** Header badge that opens the "Choose Call Engine" dropdown (engines, chat model, voice settings). */
export function CallEngineMenu({
  badgeLabel,
  statusDot,
  options,
  modelPickerDisabled,
  onSelect,
  onOpenSettings,
}: CallEngineMenuProps) {
  const menu = useDisclosure();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={menu.toggle}
        className="inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-surface-elevated px-3 py-1 text-xs font-medium text-white hover:border-brand/40 cursor-pointer transition"
        title="Choose voice call engine / model"
      >
        <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_DOT[statusDot])} />
        <span className="truncate">{badgeLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 text-subtle" />
      </button>

      {menu.open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-80 rounded-2xl border border-white/12 bg-surface-elevated p-2 shadow-2xl backdrop-blur-xl">
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-subtle">
            Choose Call Engine
          </div>

          {options.map((option, index) => (
            <button
              key={option.engine}
              type="button"
              onClick={() => {
                menu.setOpen(false);
                onSelect(option);
              }}
              className={cn(
                index > 0 && 'mt-1',
                'flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left cursor-pointer border-0 transition',
                option.active ? 'bg-brand/20 text-white' : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
              )}
            >
              <div className="flex w-full items-center justify-between text-xs font-semibold text-white">
                <span>{option.label}</span>
                {option.active && (
                  <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-on">Active</span>
                )}
              </div>
              <span className="text-[11px] text-subtle">{option.description}</span>
            </button>
          ))}

          <div className="mt-1.5 border-t border-white/[0.08] pt-2 px-2 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Chat / Cascade Model
            </div>
            <ModelPicker disabled={modelPickerDisabled} />
            <button
              type="button"
              onClick={() => {
                menu.setOpen(false);
                onOpenSettings();
              }}
              className="flex w-full items-center gap-2 rounded-xl border-0 bg-transparent px-2 py-1.5 text-left text-xs text-subtle hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Open Voice &amp; Offline Models Settings…</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
