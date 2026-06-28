import type { MouseEvent, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, EllipsisVertical, RotateCw, X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { BrowserProfile } from '@flexcrew/core/types/browserProfiles.js';

const navButton =
  'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-subtle-light transition hover:bg-white/[0.08] hover:text-white disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent';

/** Back / forward / reload, the address bar (passed in) and the profile and "⋮" buttons. */
export function BrowserToolbar({
  compact,
  canGoBack,
  canGoForward,
  canReload,
  loading,
  onBack,
  onForward,
  onReloadOrStop,
  omnibox,
  profile,
  onOpenProfileMenu,
  onOpenMenu,
  menuOpen,
}: {
  compact: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  canReload: boolean;
  loading: boolean;
  onBack: () => void;
  onForward: () => void;
  onReloadOrStop: () => void;
  omnibox: ReactNode;
  profile?: BrowserProfile;
  onOpenProfileMenu: (event: MouseEvent<HTMLElement>) => void;
  onOpenMenu: (event: MouseEvent<HTMLElement>) => void;
  menuOpen: boolean;
}) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 bg-surface-card px-1.5">
      <button type="button" className={navButton} disabled={!canGoBack} title="Back" aria-label="Back" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" />
      </button>
      {!compact && (
        <button type="button" className={navButton} disabled={!canGoForward} title="Forward" aria-label="Forward" onClick={onForward}>
          <ArrowRight className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        className={navButton}
        disabled={!canReload}
        title={loading ? 'Stop loading' : 'Reload'}
        aria-label={loading ? 'Stop loading' : 'Reload'}
        onClick={onReloadOrStop}
      >
        {loading ? <X className="h-4 w-4" /> : <RotateCw className="h-3.5 w-3.5" />}
      </button>
      <div className="mx-1 flex min-w-0 flex-1">{omnibox}</div>
      {profile && (
        <button
          type="button"
          onClick={onOpenProfileMenu}
          title={`Profile: ${profile.name}`}
          aria-label={`Browser profile: ${profile.name}`}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-transparent px-1 text-micro text-subtle-light hover:bg-white/[0.08] hover:text-white"
        >
          <span
            className={cn(
              'grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold',
              profile.persistent ? 'bg-brand text-brand-on' : 'bg-white/[0.12] text-white'
            )}
          >
            {profile.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          {!compact && <span className="max-w-24 truncate pr-1">{profile.name.replace(/\s*\(.*\)$/, '')}</span>}
        </button>
      )}
      <button
        type="button"
        className={cn(navButton, menuOpen && 'bg-white/[0.08] text-white')}
        title="Browser menu"
        aria-label="Browser menu"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={onOpenMenu}
      >
        <EllipsisVertical className="h-4 w-4" />
      </button>
    </div>
  );
}
