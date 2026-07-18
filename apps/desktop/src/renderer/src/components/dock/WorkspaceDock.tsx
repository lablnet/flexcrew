import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@lablnet/ui';
import { useDockview } from '../../hooks/useDockview.js';
import { useResizablePanel } from '../../hooks/useResizablePanel.js';
import type { PaneId, PaneLayout } from '../../lib/layout/paneLayout.js';

const MIN_WIDTH = 380;
/** In a narrow window the dock gives way, down to this, before the chat gets too narrow to read. */
const SQUEEZED_WIDTH = 300;
/** The chat beside the dock never gets narrower than this: the dock gives way first. */
const MIN_CHAT_WIDTH = 420;
const maxDockWidth = () => Math.max(MIN_WIDTH, Math.round(window.innerWidth * 0.7));

interface WorkspaceDockProps {
  layout: PaneLayout;
  panes: readonly PaneId[];
  onLayout: (layout: PaneLayout) => void;
  /** `visible` is false while another tab of the same group is in front. */
  renderPane: (pane: PaneId, visible: boolean) => ReactNode;
}

/**
 * The dock beside the chat: panes as tabs that can be dragged into splits, resized and closed.
 * Markup only; `useDockview` keeps the library and our layout model in step.
 */
export function WorkspaceDock({ layout, panes, onLayout, renderPane }: WorkspaceDockProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const { hosts, visible } = useDockview(container, layout, onLayout);
  const panel = useResizablePanel({ storageKey: 'flexcrew.dock.width.v1', defaultSize: 620, min: MIN_WIDTH, max: maxDockWidth, axis: 'x', direction: -1 });
  return (
    <aside aria-label="Docked panes" style={{ width: panel.size, minWidth: SQUEEZED_WIDTH, maxWidth: `calc(100% - ${MIN_CHAT_WIDTH}px)` }} className="relative flex h-full min-h-0 shrink flex-col border-l border-white/[0.06] bg-surface-sidebar">
      <div {...panel.handleProps} aria-label="Resize docked panes" title="Drag to resize · Double-click to maximize"
        className={cn('absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none transition-colors hover:bg-brand/40 focus-visible:bg-brand/40', panel.resizing && 'bg-brand/50')} />
      <div ref={container} className="flexcrew-dock min-h-0 flex-1" />
      {panes.map(pane => (hosts[pane] ? createPortal(renderPane(pane, visible[pane] !== false), hosts[pane]!, pane) : null))}
    </aside>
  );
}
