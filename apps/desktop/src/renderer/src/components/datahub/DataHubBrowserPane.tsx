import type { ReactNode, Ref } from 'react';
import { Globe } from 'lucide-react';
import { useDataHubBrowserPanel } from '../../hooks/useDataHubBrowserPanel.js';
import { useBrowserToolbarExtras } from '../../hooks/useBrowserToolbarExtras.js';
import { useBrowserChrome } from '../../hooks/useBrowserChrome.js';
import { useBrowserViewCovered } from '../../hooks/useBrowserViewCover.js';
import { type DataHubBrowserHandle } from '../../hooks/useDataHubBrowserViewport.js';
import { ContextMenu, EmptyState, InlineError } from '@flexcrew/ui';
import { DataHubBrowserTabs } from './DataHubBrowserTabs.js';
import { DataHubTemplateBuilder } from './DataHubTemplateBuilder.js';
import { DataHubRunStatus } from './DataHubRunStatus.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';
import { BrowserToolbar } from './browser/BrowserToolbar.js';
import { BrowserOmnibox } from './browser/BrowserOmnibox.js';
import { BrowserAgentBar } from './browser/BrowserAgentBar.js';
import { BrowserBookmarksBar } from './browser/BrowserBookmarksBar.js';

export type { DataHubBrowserHandle } from '../../hooks/useDataHubBrowserViewport.js';

/**
 * The agent's browser: tab strip, toolbar with address bar, bookmarks bar, an
 * infobar saying who controls the page, and the page itself (a native view laid
 * over the placeholder). Composition only; behaviour lives in the hooks.
 */
export function DataHubBrowserPane({
  sessionName,
  onCatalogChange,
  onBrowserFocusChange,
  covered = false,
  browserRef,
  windowControls,
}: {
  sessionName: string;
  onCatalogChange: () => void;
  onBrowserFocusChange?: (waiting: boolean) => void;
  covered?: boolean;
  browserRef?: Ref<DataHubBrowserHandle>;
  /** Buttons for the container (maximize, minimize, close) shown at the end of the tab strip. */
  windowControls?: ReactNode;
}) {
  const viewCovered = useBrowserViewCovered();
  const {
    state, url, setUrl, error, busy, showPreview, setShowPreview, builderOpen, setBuilderOpen,
    placeholder, prepareRun, perform, control, tabAction, openTab, setEditingUrl,
  } = useDataHubBrowserPanel({
    sessionName,
    covered,
    occluded: viewCovered,
    browserRef,
    onBrowserFocusChange,
  });
  const extras = useBrowserToolbarExtras({
    sessionName,
    currentUrl: state?.url ?? '',
    currentTitle: state?.title ?? '',
    addressInput: url,
    profileId: state?.profileId,
  });
  const chrome = useBrowserChrome({
    sessionName, state, busy, builderOpen, extras, control, perform, setUrl, setEditingUrl,
    setShowPreview, setBuilderOpen, onCatalogChange, openTab,
  });

  return (
    <section
      ref={chrome.rootRef}
      onKeyDown={chrome.onRootKeyDown}
      className="flex min-h-0 flex-1 flex-col bg-surface-sidebar"
      aria-label="Browser"
    >
      <DataHubBrowserTabs
        state={state}
        busy={busy}
        windowControls={windowControls}
        onAction={tabAction}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          chrome.navigate(url);
        }}
      >
        <BrowserToolbar
          compact={chrome.compact}
          canGoBack={!!state?.canGoBack && !chrome.agentControls}
          canGoForward={!!state?.canGoForward && !chrome.agentControls}
          canReload={!!state?.open && !chrome.agentControls}
          loading={!!state?.loading}
          onBack={() => control('back')}
          onForward={() => control('forward')}
          onReloadOrStop={() => control(state?.loading ? 'stop' : 'reload')}
          profile={chrome.activeProfile}
          onOpenProfileMenu={chrome.openProfileMenu}
          onOpenMenu={chrome.openMenu}
          menuOpen={!!chrome.menu}
          omnibox={
            <BrowserOmnibox
              inputRef={chrome.omniboxRef}
              value={url}
              disabled={chrome.agentControls}
              site={chrome.site}
              focused={chrome.omniboxFocused}
              suggestions={extras.suggestions}
              showSuggestions={chrome.suggestionsVisible}
              bookmarked={extras.isBookmarked}
              canBookmark={!!state?.url && !chrome.narrow}
              listboxId={chrome.listboxId}
              highlight={chrome.highlight}
              onChange={chrome.onOmniboxChange}
              onFocus={chrome.onOmniboxFocus}
              onBlur={chrome.onOmniboxBlur}
              onKeyDown={chrome.onOmniboxKeyDown}
              onPick={chrome.navigate}
              onToggleBookmark={chrome.toggleBookmark}
            />
          }
        />
      </form>
      {extras.bookmarksBarOpen && (
        <BrowserBookmarksBar bookmarks={extras.snapshot?.bookmarks ?? []} onOpen={chrome.navigate} />
      )}
      {chrome.agentBar && <BrowserAgentBar model={chrome.agentBar} narrow={chrome.narrow} />}
      {builderOpen && (
        <DataHubTemplateBuilder
          key={`${sessionName}:${state?.activeTabId ?? 'default'}`}
          sessionName={sessionName}
          state={state}
          prepareSelection={prepareRun}
          onCatalogChange={onCatalogChange}
          onClose={() => setBuilderOpen(false)}
        />
      )}
      <DataHubRunStatus state={state} busy={busy} control={control} />
      {(error || state?.error) && (
        <div className="max-h-32 shrink-0 overflow-auto px-3 py-1.5">
          <InlineError title="Browser error" message={error || state?.error || ''} />
        </div>
      )}
      {!!state?.preview.length && !state.handoff && !builderOpen && (
        <button
          type="button"
          className="shrink-0 cursor-pointer border-0 bg-indigo-500/10 px-3 py-1.5 text-left text-xs text-indigo-300"
          onClick={() => setShowPreview(!showPreview)}
        >
          {showPreview ? 'Return to browser' : `Preview extracted rows (${state.preview.length} shown)`}
        </button>
      )}
      <div ref={placeholder} className="relative min-h-0 flex-1 bg-surface-canvas">
        {showPreview ? (
          <div className="absolute inset-0 overflow-auto p-2">
            <DataHubRecordsTable rows={state?.preview ?? []} compact />
          </div>
        ) : !state?.open ? (
          <div className="flex h-full overflow-y-auto">
            {/* m-auto, not items-center: in a short pane the block starts at the top instead of running up over the toolbar. */}
            <div className="m-auto">
              <EmptyState
                compact
                icon={Globe}
                title="Start browsing"
                hint="Type an address above (⌘L), pick a bookmark, or ask the agent to open a page. Pages stay open between turns."
              />
            </div>
          </div>
        ) : viewCovered && !covered ? (
          // The page is hidden while a menu or resize drag is over it.
          <div className="absolute inset-0 bg-surface-canvas" />
        ) : null}
      </div>
      {chrome.menu && (
        <ContextMenu x={chrome.menu.x} y={chrome.menu.y} items={chrome.menuItems} onClose={chrome.closeMenu} label="Browser menu" />
      )}
      {chrome.profileMenu && (
        <ContextMenu
          x={chrome.profileMenu.x}
          y={chrome.profileMenu.y}
          items={chrome.profileMenuItems}
          onClose={chrome.closeProfileMenu}
          label="Browser profiles"
        />
      )}
    </section>
  );
}
