import { useCallback, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Globe, Maximize2, Minimize2, PanelRightOpen, X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { DataHubBrowserPane } from '../../datahub/DataHubBrowserPane.js';
import { useResizablePanel } from '../../../hooks/useResizablePanel.js';

/** Side panel width without the browser, and the (wider) width remembered while it is open. */
export const DEFAULT_SIDEBAR_SIZE = { storageKey: 'flexcrew.rightSidebar.width', defaultWidth: 320 };
export const BROWSER_SIDEBAR_SIZE = {
  storageKey: 'flexcrew.rightSidebar.browserWidth',
  defaultWidth: 640,
};

const MIN_HEIGHT = 220;

/** Side panels have no DataHub catalog to refresh; a stable no-op keeps the pane's props steady. */
const noop = () => {};

interface SidebarBrowserSectionProps {
  sessionName: string;
  browserOpen: boolean;
  browserCovered?: boolean;
  onToggleBrowser?: () => void;
  /** Move the browser into the dock beside the chat. */
  onDockBrowser?: () => void;
  defaultHeight?: number;
}

const windowButton =
  'grid h-7 w-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-white/[0.08] hover:text-white';

/**
 * Browser inside a side panel (Cowork, Code). Its height is drag-resizable and
 * remembered; "fill" stretches it over the whole panel. The browser's own tab strip
 * carries the window buttons, so there is no separate header.
 */
export function SidebarBrowserSection({
  sessionName,
  browserOpen,
  browserCovered = false,
  onToggleBrowser,
  onDockBrowser,
  defaultHeight = 560,
}: SidebarBrowserSectionProps) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  // Up to the full height of the scrolling side panel, leaving the resize handle visible.
  const maxHeight = useCallback(
    () => (sectionRef.current?.parentElement?.clientHeight ?? 800) - 8,
    []
  );
  const panel = useResizablePanel({
    storageKey: 'flexcrew.sidebarBrowser.height',
    defaultSize: defaultHeight,
    min: MIN_HEIGHT,
    max: maxHeight,
    axis: 'y',
    direction: 1,
  });

  if (!browserOpen || !sessionName) return null;

  const windowControls = (
    <>
      {onDockBrowser && (
        <button type="button" onClick={onDockBrowser} title="Keep the browser open beside the chat" aria-label="Dock browser beside chat" className={windowButton}>
          <PanelRightOpen className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={panel.toggleMaximize}
        title={panel.maximized ? 'Restore browser size' : 'Fill the side panel'}
        aria-label={panel.maximized ? 'Restore browser size' : 'Fill the side panel'}
        className={windowButton}
      >
        {panel.maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => setCollapsed(true)}
        title="Minimize browser"
        aria-label="Minimize browser"
        className={windowButton}
      >
        <ChevronUp className="h-4 w-4" />
      </button>
      {onToggleBrowser && (
        <button
          type="button"
          onClick={onToggleBrowser}
          title="Hide browser"
          aria-label="Hide browser"
          className={cn(windowButton, 'hover:bg-red-500/20 hover:text-red-300')}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </>
  );

  return (
    <div ref={sectionRef} className="flex shrink-0 flex-col border-b border-white/[0.08] bg-surface-sidebar">
      {collapsed && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-3 py-2 text-left text-xs text-subtle-light hover:bg-white/[0.04] hover:text-white"
        >
          <Globe className="h-3.5 w-3.5 text-brand-light" />
          <span className="flex-1 font-medium">Browser</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
      <div
        className="w-full flex-col overflow-hidden"
        style={{ height: panel.size, display: collapsed ? 'none' : 'flex' }}
      >
        <DataHubBrowserPane
          sessionName={sessionName}
          covered={browserCovered || collapsed}
          onCatalogChange={noop}
          windowControls={windowControls}
        />
      </div>
      {!collapsed && (
        <div
          {...panel.handleProps}
          aria-label="Resize browser height"
          title="Drag to resize · Double-click to fill the panel"
          className={cn(
            'flex h-2 w-full cursor-row-resize touch-none items-center justify-center outline-none transition-colors',
            'hover:bg-brand/30 focus-visible:bg-brand/30',
            panel.resizing && 'bg-brand/50'
          )}
        >
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>
      )}
    </div>
  );
}
