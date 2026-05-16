import {
  useRef,
  useCallback,
  useState,
  useImperativeHandle,
  type Ref,
  type RefObject,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DataHubBrowserPane, type DataHubBrowserHandle } from './DataHubBrowserPane.js';

interface SidebarProps {
  containerRef: RefObject<HTMLDivElement | null>;
  browserRef: Ref<DataHubBrowserHandle>;
  sessionName: string;
  covered: boolean;
  catalog: ReactNode;
  status: ReactNode;
  onCatalogChange(): void;
}
/** Own sidebar collapse/resize geometry while keeping the same browser pane mounted. */
export function DataHubSidebar({
  containerRef,
  browserRef,
  sessionName,
  covered,
  catalog,
  status,
  onCatalogChange,
}: SidebarProps) {
  const paneRef = useRef<DataHubBrowserHandle>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<'both' | 'browser' | 'catalog'>('both');
  const [collapsed, setCollapsed] = useState(false);
  const focusedLayout = useRef<'both' | 'browser' | 'catalog' | null>(null);
  /** Give the human room to sign in or select fields, then restore their split unless they chose another layout. */
  const onBrowserFocusChange = useCallback((waiting: boolean) => {
    if (waiting) {
      setCollapsed(false);
      setLayout((current) => {
        if (!focusedLayout.current) focusedLayout.current = current;
        return 'browser';
      });
    } else if (focusedLayout.current) {
      const previous = focusedLayout.current;
      focusedLayout.current = null;
      setLayout((current) => (current === 'browser' ? previous : current));
    }
  }, []);
  const [sidebarWidth, setSidebarWidth] = useState(45);
  const [catalogHeight, setCatalogHeight] = useState(32);
  const drag = useRef<'width' | 'height' | null>(null);
  /** Capture the pointer so dragging remains associated with the chosen resize axis. */
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>, axis: 'width' | 'height') => {
    event.preventDefault();
    drag.current = axis;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  /** Convert pointer coordinates into bounded pane percentages relative to the correct container. */
  const resize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    // Keep chat/sidebar sizing relative to the whole page, and the vertical split relative to the sidebar.
    if (drag.current === 'width') {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect)
        setSidebarWidth(
          Math.max(25, Math.min(75, ((rect.right - event.clientX) / rect.width) * 100))
        );
    } else {
      const rect = sidebarRef.current?.getBoundingClientRect();
      if (rect)
        setCatalogHeight(
          Math.max(15, Math.min(70, ((event.clientY - rect.top) / rect.height) * 100))
        );
    }
  };
  /** Release resize intent when the pointer ends, cancels, or loses capture. */
  const stopResize = () => {
    drag.current = null;
  };

  useImperativeHandle(
    browserRef,
    () => ({
      /** Restore the browser's viewport before any user-initiated browser workflow. */
      prepareRun: async () => {
        setCollapsed(false);
        setLayout('both');
        await paneRef.current?.prepareRun();
      },
    }),
    []
  );
  return (
    <>
      {/* Resizable DataHub sidebar; native browser stays mounted when collapsed. */}
      {!collapsed && (
        <div
          role="separator"
          aria-label="Resize DataHub sidebar"
          aria-orientation="vertical"
          aria-valuemin={25}
          aria-valuemax={75}
          aria-valuenow={Math.round(sidebarWidth)}
          tabIndex={0}
          onPointerDown={(event) => beginResize(event, 'width')}
          onPointerMove={resize}
          onPointerUp={stopResize}
          onPointerCancel={stopResize}
          onLostPointerCapture={stopResize}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              setSidebarWidth((value) =>
                Math.max(25, Math.min(75, value + (event.key === 'ArrowLeft' ? 2 : -2)))
              );
            }
          }}
          className="w-1.5 shrink-0 cursor-col-resize touch-none bg-white/5 hover:bg-indigo-500/40 focus:bg-indigo-500/40"
        />
      )}
      <div
        ref={sidebarRef}
        style={{
          width: collapsed ? 40 : `${sidebarWidth}%`,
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
            onClick={() => setCollapsed((value) => !value)}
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
                onClick={() => setLayout(option)}
                className={`rounded px-2 py-1 text-micro border-0 cursor-pointer ${layout === option ? 'bg-indigo-500/20 text-indigo-300' : 'bg-transparent text-subtle-muted hover:text-white'}`}
              >
                {option === 'both'
                  ? 'Both'
                  : option === 'browser'
                    ? 'Browser only'
                    : 'Catalog only'}
              </button>
            ))}
        </div>
        <div
          className="flex flex-col min-h-0"
          style={{
            display: collapsed || layout === 'browser' ? 'none' : 'flex',
            height: layout === 'both' ? `${catalogHeight}%` : undefined,
            flexGrow: layout === 'catalog' ? 1 : 0,
            flexBasis: layout === 'catalog' ? 0 : undefined,
            flexShrink: 0,
          }}
        >
          {catalog}
        </div>
        {!collapsed && layout === 'both' && (
          <div
            role="separator"
            aria-label="Resize catalog and browser"
            aria-orientation="horizontal"
            aria-valuemin={15}
            aria-valuemax={70}
            aria-valuenow={Math.round(catalogHeight)}
            tabIndex={0}
            onPointerDown={(event) => beginResize(event, 'height')}
            onPointerMove={resize}
            onPointerUp={stopResize}
            onPointerCancel={stopResize}
            onLostPointerCapture={stopResize}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                setCatalogHeight((value) =>
                  Math.max(15, Math.min(70, value + (event.key === 'ArrowDown' ? 3 : -3)))
                );
              }
            }}
            className="h-1.5 shrink-0 cursor-row-resize touch-none bg-white/5 hover:bg-indigo-500/40 focus:bg-indigo-500/40"
          />
        )}
        <div
          className="flex flex-1 flex-col min-h-0"
          style={{ display: collapsed || layout === 'catalog' ? 'none' : 'flex' }}
        >
          {status}
          <DataHubBrowserPane
            browserRef={paneRef}
            covered={covered || collapsed || layout === 'catalog'}
            sessionName={sessionName}
            onCatalogChange={onCatalogChange}
            onBrowserFocusChange={onBrowserFocusChange}
          />
        </div>
      </div>
    </>
  );
}
