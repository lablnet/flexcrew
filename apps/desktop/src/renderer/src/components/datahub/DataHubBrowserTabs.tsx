import { Plus, X } from 'lucide-react';
import type { BrowserTabAction, DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';

/** Render native page tabs with explicit close targets; the host rejects switches during active work. */
export function DataHubBrowserTabs({
  state,
  busy,
  onAction,
}: {
  state: DataHubBrowserState | null;
  busy: boolean;
  onAction(action: BrowserTabAction): void;
}) {
  const locked =
    busy ||
    !!state?.handoff ||
    state?.execution?.status === 'running' ||
    state?.execution?.status === 'waiting';
  return (
    <div
      aria-label="Browser tabs"
      className="flex shrink-0 items-center gap-1 border-b border-white/10 px-2 pb-1"
    >
      <div
        className="flex min-w-0 flex-1 gap-1 overflow-x-auto"
        role="tablist"
        aria-label="Open browser pages"
      >
        {state?.tabs?.map((tab) => (
          <div
            key={tab.id}
            className={
              'flex min-w-0 max-w-40 shrink-0 items-center rounded-t-md border border-b-0 border-white/10 ' +
              (state.activeTabId === tab.id ? 'bg-white/10' : 'bg-white/[0.025]')
            }
          >
            <button
              type="button"
              role="tab"
              data-tab-id={tab.id}
              aria-selected={state.activeTabId === tab.id}
              disabled={locked}
              title={tab.url || 'New tab'}
              onClick={() => onAction({ action: 'select', tabId: tab.id })}
              className="min-w-0 truncate border-0 bg-transparent px-2 py-1.5 text-2xs text-subtle-muted cursor-pointer disabled:opacity-40"
            >
              {tab.title || 'New tab'}
            </button>
            <button
              type="button"
              aria-label={`Close tab ${tab.title}`}
              title="Close tab"
              disabled={locked}
              onClick={() => onAction({ action: 'close', tabId: tab.id })}
              className="shrink-0 border-0 bg-transparent p-1 text-subtle-muted hover:text-white cursor-pointer disabled:opacity-40"
            >
              <X size={10} />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        title="New browser tab"
        aria-label="New browser tab"
        disabled={locked}
        onClick={() => onAction({ action: 'new' })}
        className="shrink-0 rounded border-0 bg-transparent p-1.5 text-subtle-muted hover:bg-white/10 cursor-pointer disabled:opacity-40"
      >
        <Plus size={13} />
      </button>
    </div>
  );
}
