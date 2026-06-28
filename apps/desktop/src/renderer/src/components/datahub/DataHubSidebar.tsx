import type { Ref, RefObject, ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DataHubBrowserPane, type DataHubBrowserHandle } from './DataHubBrowserPane.js';
import {
  CATALOG_HEIGHT_RANGE,
  SIDEBAR_WIDTH_RANGE,
  useDataHubSidebarLayout,
} from '../../hooks/useDataHubSidebarLayout.js';

const LAYOUT_LABELS = { both: 'Both', browser: 'Browser only', catalog: 'Catalog only' } as const;

interface SidebarProps {
  containerRef: RefObject<HTMLDivElement | null>;
  browserRef: Ref<DataHubBrowserHandle>;
  sessionName: string;
  covered: boolean;
  catalog: ReactNode;
  status: ReactNode;
  onCatalogChange(): void;
}
/** Sidebar collapse/resize layout around the catalog and the (always mounted) browser pane. */
export function DataHubSidebar({
  containerRef,
  browserRef,
  sessionName,
  covered,
  catalog,
  status,
  onCatalogChange,
}: SidebarProps) {
  const sidebar = useDataHubSidebarLayout({ containerRef, browserRef });
  const { collapsed, layout } = sidebar;
  return (
    <>
      {/* Resizable DataHub sidebar; native browser stays mounted when collapsed. */}
      {!collapsed && (
        <div
          role="separator"
          aria-label="Resize DataHub sidebar"
          aria-orientation="vertical"
          aria-valuemin={SIDEBAR_WIDTH_RANGE.min}
          aria-valuemax={SIDEBAR_WIDTH_RANGE.max}
          aria-valuenow={sidebar.sidebarWidth}
          tabIndex={0}
          {...sidebar.widthHandle}
          className="w-1.5 shrink-0 cursor-col-resize touch-none bg-white/5 hover:bg-indigo-500/40 focus:bg-indigo-500/40"
        />
      )}
      <div
        ref={sidebar.sidebarRef}
        style={{
          width: collapsed ? 40 : `${sidebar.sidebarWidthPercent}%`,
          minWidth: collapsed ? 40 : 280,
          maxWidth: collapsed ? 40 : 'calc(100% - 260px)',
        }}
        className="shrink-0 border-l border-white/[0.06] bg-surface-sidebar flex flex-col min-h-0"
      >
        <div className="shrink-0 flex items-center gap-1 px-2 py-2 border-b border-white/[0.06]">
          <button
            type="button"
            aria-label={collapsed ? 'Expand DataHub sidebar' : 'Collapse DataHub sidebar'}
            title={collapsed ? 'Expand DataHub sidebar' : 'Collapse DataHub sidebar'}
            onClick={sidebar.toggleCollapsed}
            className="p-1 text-subtle-muted hover:text-white bg-transparent border-0 cursor-pointer"
          >
            {collapsed ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
          {!collapsed &&
            (['both', 'browser', 'catalog'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={layout === option}
                onClick={() => sidebar.setLayout(option)}
                className={`rounded px-2 py-1 text-micro border-0 cursor-pointer ${layout === option ? 'bg-indigo-500/20 text-indigo-300' : 'bg-transparent text-subtle-muted hover:text-white'}`}
              >
                {LAYOUT_LABELS[option]}
              </button>
            ))}
        </div>
        <div
          className="flex flex-col min-h-0"
          style={{
            display: sidebar.showCatalog ? 'flex' : 'none',
            height: layout === 'both' ? `${sidebar.catalogHeightPercent}%` : undefined,
            flexGrow: layout === 'catalog' ? 1 : 0,
            flexBasis: layout === 'catalog' ? 0 : undefined,
            flexShrink: 0,
          }}
        >
          {catalog}
        </div>
        {sidebar.showSplitHandle && (
          <div
            role="separator"
            aria-label="Resize catalog and browser"
            aria-orientation="horizontal"
            aria-valuemin={CATALOG_HEIGHT_RANGE.min}
            aria-valuemax={CATALOG_HEIGHT_RANGE.max}
            aria-valuenow={sidebar.catalogHeight}
            tabIndex={0}
            {...sidebar.heightHandle}
            className="h-1.5 shrink-0 cursor-row-resize touch-none bg-white/5 hover:bg-indigo-500/40 focus:bg-indigo-500/40"
          />
        )}
        <div
          className="flex flex-1 flex-col min-h-0"
          style={{ display: sidebar.showBrowser ? 'flex' : 'none' }}
        >
          {status}
          <DataHubBrowserPane
            browserRef={sidebar.paneRef}
            covered={covered || !sidebar.showBrowser}
            sessionName={sessionName}
            onCatalogChange={onCatalogChange}
            onBrowserFocusChange={sidebar.onBrowserFocusChange}
          />
        </div>
      </div>
    </>
  );
}
