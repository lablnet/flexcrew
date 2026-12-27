import type { KeyboardEvent, RefObject } from 'react';
import { Globe, Lock, ShieldAlert, ShieldX, Star, Bookmark, History } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { BrowserAutocompleteItem } from '@flexcrew/core/types/browserProfiles.js';
import type { SiteIndicator } from '../../../lib/browserChrome.js';

const SITE_ICON: Record<SiteIndicator, { icon: typeof Globe; className: string; label: string }> = {
  none: { icon: Globe, className: 'text-subtle', label: 'Enter a web address' },
  secure: { icon: Lock, className: 'text-subtle', label: 'Secure connection (https)' },
  insecure: { icon: Globe, className: 'text-amber-300', label: 'Not secure (http)' },
  ask: { icon: ShieldAlert, className: 'text-amber-300', label: 'Site permission: the agent must ask before acting here' },
  blocked: { icon: ShieldX, className: 'text-rose-300', label: 'Site permission: the agent is blocked on this site' },
};

/** DOM id of one suggestion, referenced by the input's aria-activedescendant. */
const optionId = (listboxId: string, index: number) => `${listboxId}-option-${index}`;

/**
 * Pill-shaped address bar with site status, bookmark star and history/bookmark
 * suggestions. A combobox: the highlighted suggestion (`highlight`, driven by the
 * arrow keys in the hook) is announced via aria-activedescendant.
 */
export function BrowserOmnibox({
  inputRef,
  value,
  disabled,
  site,
  focused,
  suggestions,
  showSuggestions,
  listboxId,
  highlight,
  bookmarked,
  canBookmark,
  onChange,
  onFocus,
  onBlur,
  onKeyDown,
  onPick,
  onToggleBookmark,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  /** The agent has control: the address is shown but cannot be edited. */
  disabled: boolean;
  site: SiteIndicator;
  focused: boolean;
  suggestions: BrowserAutocompleteItem[];
  showSuggestions: boolean;
  /** Stable id for the suggestions listbox. */
  listboxId: string;
  /** Index of the keyboard-highlighted suggestion, or -1. */
  highlight: number;
  bookmarked: boolean;
  canBookmark: boolean;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onPick: (url: string) => void;
  onToggleBookmark: () => void;
}) {
  const { icon: SiteIcon, className: siteClass, label: siteLabel } = SITE_ICON[site];
  return (
    <div className="relative min-w-0 flex-1">
      <div
        className={cn(
          'flex h-8 items-center gap-2 rounded-full border px-3 transition-colors',
          focused
            ? 'border-brand/70 bg-surface-input ring-2 ring-brand/20'
            : 'border-transparent bg-surface-input hover:bg-surface-hover'
        )}
      >
        <SiteIcon aria-label={siteLabel} className={cn('h-3.5 w-3.5 shrink-0', siteClass)} />
        <input
          ref={inputRef}
          aria-label="Address bar"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={listboxId}
          aria-activedescendant={showSuggestions && highlight >= 0 ? optionId(listboxId, highlight) : undefined}
          spellCheck={false}
          autoComplete="off"
          className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.8125rem] text-white outline-none placeholder:text-subtle-dim disabled:cursor-not-allowed disabled:text-subtle-light"
          value={value}
          disabled={disabled}
          title={disabled ? 'The agent is using this page. Press Take control to browse yourself.' : undefined}
          onFocus={(event) => {
            event.currentTarget.select();
            onFocus();
          }}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Search or type a web address"
        />
        {canBookmark && (
          <button
            type="button"
            title={bookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            aria-pressed={bookmarked}
            onClick={onToggleBookmark}
            className="-mr-1.5 grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white"
          >
            <Star className={cn('h-3.5 w-3.5', bookmarked && 'fill-amber-400 text-amber-400')} />
          </button>
        )}
      </div>
      {showSuggestions && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-white/10 bg-surface-menu py-1.5 shadow-xl"
        >
          {suggestions.map((item, index) => {
            const Icon = item.kind === 'bookmark' ? Bookmark : History;
            const selected = index === highlight;
            return (
              <button
                key={item.url}
                id={optionId(listboxId, index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={selected}
                // mousedown keeps focus in the input until the pick is handled.
                onMouseDown={(event) => {
                  event.preventDefault();
                  onPick(item.url);
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 border-0 px-3 py-2 text-left hover:bg-white/[0.06]',
                  selected ? 'bg-white/[0.08]' : 'bg-transparent'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-subtle" />
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-white">{item.title || item.url}</span>
                <span className="max-w-[45%] shrink-0 truncate text-1xs text-brand-lighter">
                  {item.url.replace(/^https?:\/\/(www\.)?/, '')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
