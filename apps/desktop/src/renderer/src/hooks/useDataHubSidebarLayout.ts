import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  type RefObject,
} from 'react';
import { setBrowserViewCover } from '../lib/browserViewCover.js';
import type { DataHubBrowserHandle } from './useDataHubBrowserViewport.js';

export type DataHubSidebarLayout = 'both' | 'browser' | 'catalog';

/** Width of the sidebar as a percentage of the page, and the catalog's share of the sidebar height. */
export const SIDEBAR_WIDTH_RANGE = { min: 25, max: 75 } as const;
export const CATALOG_HEIGHT_RANGE = { min: 15, max: 70 } as const;

/** Cover reason held while a split is dragged, so the native page cannot swallow the pointer. */
const RESIZE_COVER = 'datahub-sidebar-resize';

const clampTo = (range: { min: number; max: number }, value: number) =>
  Math.max(range.min, Math.min(range.max, value));

interface Options {
  /** Page container the sidebar width is measured against. */
  containerRef: RefObject<HTMLDivElement | null>;
  /** Handle the DataHub page uses to prepare the browser before a run. */
  browserRef: Ref<DataHubBrowserHandle>;
}

/**
 * Collapse, layout and resize state for the DataHub sidebar (catalog above the
 * browser). Dragging a split occludes the native browser page; the cover is
 * released on pointer end and on unmount, so the page is never left hidden.
 */
export function useDataHubSidebarLayout({ containerRef, browserRef }: Options) {
  const paneRef = useRef<DataHubBrowserHandle>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<DataHubSidebarLayout>('both');
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(45);
  const [catalogHeight, setCatalogHeight] = useState(32);
  const drag = useRef<'width' | 'height' | null>(null);
  const focusedLayout = useRef<DataHubSidebarLayout | null>(null);

  useEffect(() => () => setBrowserViewCover(RESIZE_COVER, false), []);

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

  const toggleCollapsed = useCallback(() => setCollapsed((value) => !value), []);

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

  /** Convert pointer coordinates into bounded pane percentages relative to the correct container. */
  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (drag.current === 'width') {
        // Sidebar width is relative to the whole page.
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) setSidebarWidth(clampTo(SIDEBAR_WIDTH_RANGE, ((rect.right - event.clientX) / rect.width) * 100));
      } else if (drag.current === 'height') {
        // The vertical split is relative to the sidebar itself.
        const rect = sidebarRef.current?.getBoundingClientRect();
        if (rect) setCatalogHeight(clampTo(CATALOG_HEIGHT_RANGE, ((event.clientY - rect.top) / rect.height) * 100));
      }
    },
    [containerRef]
  );

  /** Release resize intent when the pointer ends, cancels, or loses capture. */
  const stopResize = useCallback(() => {
    drag.current = null;
    setBrowserViewCover(RESIZE_COVER, false);
  }, []);

  /** Pointer and keyboard handlers for one split handle. */
  const handleFor = (axis: 'width' | 'height') => ({
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      drag.current = axis;
      event.currentTarget.setPointerCapture(event.pointerId);
      setBrowserViewCover(RESIZE_COVER, true);
    },
    onPointerMove,
    onPointerUp: stopResize,
    onPointerCancel: stopResize,
    onLostPointerCapture: stopResize,
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (axis === 'width' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const step = event.key === 'ArrowLeft' ? 2 : -2;
        setSidebarWidth((value) => clampTo(SIDEBAR_WIDTH_RANGE, value + step));
      } else if (axis === 'height' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 3 : -3;
        setCatalogHeight((value) => clampTo(CATALOG_HEIGHT_RANGE, value + step));
      }
    },
  });

  return {
    paneRef,
    sidebarRef,
    layout,
    setLayout,
    collapsed,
    toggleCollapsed,
    onBrowserFocusChange,
    sidebarWidth: Math.round(sidebarWidth),
    sidebarWidthPercent: sidebarWidth,
    catalogHeight: Math.round(catalogHeight),
    catalogHeightPercent: catalogHeight,
    showCatalog: !collapsed && layout !== 'browser',
    showBrowser: !collapsed && layout !== 'catalog',
    showSplitHandle: !collapsed && layout === 'both',
    widthHandle: handleFor('width'),
    heightHandle: handleFor('height'),
  };
}
