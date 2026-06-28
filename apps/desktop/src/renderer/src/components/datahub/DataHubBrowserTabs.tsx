import type { ReactNode } from 'react';
import { Globe, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { BrowserTabAction, DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import { isBrowserLocked } from '../../lib/browserChrome.js';

/**
 * Browser-style tab strip. Tabs shrink to share the width like a desktop browser;
 * the active tab joins the toolbar below it. `windowControls` (maximize, close…)
 * sit at the right end. The host rejects tab switches during active work.
 */
export function DataHubBrowserTabs({
  state,
  busy,
  onAction,
  windowControls,
}: {
  state: DataHubBrowserState | null;
  busy: boolean;
  onAction(action: BrowserTabAction): void;
  windowControls?: ReactNode;
}) {
  const locked = isBrowserLocked(state, busy);
  const tabs = state?.tabs ?? [];
  /** Blank pages read "New tab", as in a desktop browser. */
  const label = (tab: { title: string; url: string }) =>
    !tab.url || tab.url === 'about:blank' || tab.title === 'about:blank' ? 'New tab' : tab.title || tab.url;
  return (
    <div aria-label="Browser tabs" className="flex h-10 shrink-0 items-end gap-1 bg-surface-panel pl-2 pr-1 pt-1.5">
      <div className="flex min-w-0 flex-1 items-end">
        {/* The tablist holds only tabs; the New tab button follows it, as ARIA expects. */}
        <div className="flex min-w-0 shrink items-end" role="tablist" aria-label="Open browser pages">
        {tabs.length === 0 && (
          <div className="flex h-8 w-56 min-w-0 shrink items-center gap-2 rounded-t-lg bg-surface-card px-3 text-micro text-subtle">
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">New tab</span>
          </div>
        )}
        {tabs.map((tab, index) => {
          const active = state?.activeTabId === tab.id;
          const nextActive = tabs[index + 1]?.id === state?.activeTabId;
          return (
            <div
              key={tab.id}
              className={cn(
                'group relative flex h-8 w-56 min-w-[72px] shrink items-center rounded-t-lg transition-colors',
                active ? 'bg-surface-card text-white' : 'text-subtle-muted hover:bg-white/[0.05] hover:text-subtle-light'
              )}
            >
              <button
                type="button"
                role="tab"
                data-tab-id={tab.id}
                aria-selected={active}
                disabled={locked && !active}
                title={label(tab) === 'New tab' ? 'New tab' : `${label(tab)}\n${tab.url}`}
                onClick={() => !active && onAction({ action: 'select', tabId: tab.id })}
                className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent pl-3 pr-1 text-left text-micro text-inherit disabled:cursor-not-allowed disabled:opacity-50"
              >
                {active && state?.loading ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" />
                ) : (
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">{label(tab)}</span>
              </button>
              <button
                type="button"
                aria-label={`Close tab ${label(tab)}`}
                title="Close tab"
                disabled={locked}
                onClick={() => onAction({ action: 'close', tabId: tab.id })}
                className={cn(
                  'mr-1.5 grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-subtle hover:bg-white/[0.12] hover:text-white disabled:opacity-40',
                  !active && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                )}
              >
                <X className="h-3 w-3" />
              </button>
              {!active && !nextActive && index < tabs.length - 1 && (
                <span aria-hidden className="absolute right-0 top-2 h-4 w-px bg-white/10" />
              )}
            </div>
          );
        })}
        </div>
        <button
          type="button"
          title="New tab (⌘T)"
          aria-label="New tab"
          disabled={locked}
          onClick={() => onAction({ action: 'new' })}
          className="mb-1 ml-1 grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {windowControls && <div className="mb-1 flex shrink-0 items-center gap-0.5 pl-1">{windowControls}</div>}
    </div>
  );
}
