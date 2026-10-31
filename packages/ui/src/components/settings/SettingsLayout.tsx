import type { ReactNode } from 'react';
import { ArrowLeft, Search, type LucideIcon } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { filterNavGroups } from '../../lib/settingsNav.js';

export interface SettingsNavItem<Id extends string = string> {
  id: Id;
  name: string;
  icon: LucideIcon;
}

export interface SettingsNavGroup<Id extends string = string> {
  title: string;
  items: readonly SettingsNavItem<Id>[];
}

export interface SettingsLayoutProps<Id extends string> {
  groups: readonly SettingsNavGroup<Id>[];
  activeId: Id;
  onSelect: (id: Id) => void;
  search: string;
  onSearchChange: (value: string) => void;
  onBack?: () => void;
  backLabel?: string;
  title?: string;
  /** Optional top padding class for macOS hidden titlebar on desktop. */
  topPaddingClass?: string;
  children: ReactNode;
}

/**
 * Shared desktop-grade settings layout: grouped searchable left rail + scrollable content column.
 * Purely presentational; hosts own routing/state.
 */
export function SettingsLayout<Id extends string>({
  groups,
  activeId,
  onSelect,
  search,
  onSearchChange,
  onBack,
  backLabel = 'Back to app',
  title = 'Settings',
  topPaddingClass = 'pt-6',
  children,
}: SettingsLayoutProps<Id>) {
  const filtered = filterNavGroups(groups, search);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-surface-sidebar md:flex-row" role="region" aria-label={title}>
      <nav
        aria-label="Settings sections"
        className={cn(
          'flex w-full shrink-0 flex-col overflow-y-auto border-b border-white/[0.06] px-4 pb-4 md:w-72 md:border-b-0 md:border-r',
          topPaddingClass,
        )}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="mb-4 flex w-fit cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm text-subtle transition hover:bg-white/[0.06] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </button>
        )}
        <h1 className="m-0 mb-3 px-2 text-2xl font-semibold text-white">{title}</h1>
        <label className="relative mb-4 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <input
            aria-label="Search settings"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            className="w-full rounded-full border border-white/10 bg-surface-input py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50"
          />
        </label>

        <div className="space-y-4">
          {filtered.map((group) => (
            <div key={group.title}>
              <p className="m-0 mb-1.5 px-2.5 text-2xs font-medium uppercase tracking-wide text-subtle-dim">{group.title}</p>
              <div className="space-y-0.5">
                {group.items.map(({ id, name, icon: Icon }) => {
                  const active = id === activeId;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelect(id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2.5 py-2 text-left text-sm transition',
                        active
                          ? 'bg-white/[0.09] font-medium text-white'
                          : 'bg-transparent text-subtle hover:bg-white/[0.05] hover:text-white',
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-brand-lighter' : 'text-subtle')} />
                      <span className="min-w-0 truncate">{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="px-2.5 text-xs text-subtle-dim">No matching settings.</p>
          )}
        </div>
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-canvas px-6 py-8 md:px-10">
        <div className="mx-auto w-full max-w-3xl">{children}</div>
      </div>
    </div>
  );
}
