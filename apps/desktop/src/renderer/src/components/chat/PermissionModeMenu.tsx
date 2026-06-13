import { Check, ChevronDown, Flame, Hand } from 'lucide-react';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';

interface PermissionModeMenuProps {
  askMode: PermissionMode;
  setAskMode(mode: PermissionMode): void;
  showAskMenu: boolean;
  setShowAskMenu(open: boolean): void;
  below?: boolean;
}

export function PermissionModeMenu({ askMode, setAskMode, showAskMenu, setShowAskMenu, below }: PermissionModeMenuProps) {
  return (
    <div className="relative">
      <button 
        type="button"
        onClick={() => setShowAskMenu(!showAskMenu)}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-micro font-semibold text-subtle hover:text-white cursor-pointer transition"
      >
        {askMode === 'act' ? (
          <Flame className="h-3.5 w-3.5 text-amber-400" />
        ) : (
          <Hand className="h-3.5 w-3.5 text-muted-foreground" />
        )}
        <span>{askMode === 'ask' ? 'Ask' : 'Act'}</span>
        <ChevronDown className="h-3 w-3" />
      </button>

      {showAskMenu && (
        <div className={`absolute ${below ? 'top-10' : 'bottom-10'} left-0 bg-surface-menu border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-64 z-30 flex flex-col`}>
          <button 
            type="button"
            onClick={() => { setAskMode('ask'); setShowAskMenu(false); }}
            className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
          >
            <Hand className="h-4 w-4 text-white shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Ask before acting</span>
                {askMode === 'ask' && <Check className="h-3.5 w-3.5 text-blue-500" />}
              </div>
              <p className="text-2xs text-muted-foreground mt-0.5 m-0">FlexCrew pauses so you can approve each action.</p>
            </div>
          </button>

          <button 
            type="button"
            onClick={() => { setAskMode('act'); setShowAskMenu(false); }}
            className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
          >
            <Flame className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Act without asking</span>
                {askMode === 'act' && <Check className="h-3.5 w-3.5 text-blue-500" />}
              </div>
              <p className="text-2xs text-muted-foreground mt-0.5 m-0">FlexCrew works without pausing for approval.</p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
