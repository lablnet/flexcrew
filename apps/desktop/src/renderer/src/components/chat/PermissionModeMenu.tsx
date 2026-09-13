import { Check, ChevronDown, Flame, Hand, Map as MapIcon, PencilLine, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import { PERMISSION_MODE_OPTIONS, permissionModeOption, type PermissionModeIcon } from '../../lib/permissionModes.js';

interface PermissionModeMenuProps {
  askMode: PermissionMode;
  setAskMode(mode: PermissionMode): void;
  showAskMenu: boolean;
  setShowAskMenu(open: boolean): void;
  below?: boolean;
}

const ICONS: Record<PermissionModeIcon, LucideIcon> = { hand: Hand, pencil: PencilLine, map: MapIcon, shield: ShieldCheck, flame: Flame };
const ICON_CLASS: Record<PermissionModeIcon, string> = {
  hand: 'text-muted-foreground',
  pencil: 'text-emerald-400',
  map: 'text-sky-400',
  shield: 'text-indigo-300',
  flame: 'text-amber-400',
};

/** Composer menu for how much FlexCrew may do without asking. Options come from `lib/permissionModes.ts`. */
export function PermissionModeMenu({ askMode, setAskMode, showAskMenu, setShowAskMenu, below }: PermissionModeMenuProps) {
  const current = permissionModeOption(askMode);
  const CurrentIcon = ICONS[current.icon];
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setShowAskMenu(!showAskMenu)}
        aria-haspopup="menu"
        aria-expanded={showAskMenu}
        title={current.title}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-white/[0.06] border-0 text-micro font-semibold text-subtle hover:text-white cursor-pointer transition"
      >
        <CurrentIcon className={`h-3.5 w-3.5 ${ICON_CLASS[current.icon]}`} />
        <span>{current.label}</span>
        <ChevronDown className="h-3 w-3" />
      </button>

      {showAskMenu && (
        <div role="menu" aria-label="Permission mode" className={`absolute ${below ? 'top-10' : 'bottom-10'} left-0 bg-surface-menu border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-72 z-30 flex flex-col`}>
          {PERMISSION_MODE_OPTIONS.map(option => {
            const Icon = ICONS[option.icon];
            return (
              <button
                key={option.mode}
                type="button"
                role="menuitemradio"
                aria-checked={askMode === option.mode}
                onClick={() => { setAskMode(option.mode); setShowAskMenu(false); }}
                className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
              >
                <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${option.icon === 'hand' ? 'text-white' : ICON_CLASS[option.icon]}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{option.title}</span>
                    {askMode === option.mode && <Check className="h-3.5 w-3.5 text-blue-500" />}
                  </div>
                  <p className="text-2xs text-muted-foreground mt-0.5 m-0">{option.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
