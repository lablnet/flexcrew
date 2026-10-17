import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@lablnet/ui';
import { PanelRightClose } from 'lucide-react';
import { AddPaneMenu, EmptyPanel } from './PaneLauncher.js';
import { useDockview } from '../../hooks/useDockview.js';
import { useResizablePanel } from '../../hooks/useResizablePanel.js';
import type { PaneId, PaneLayout } from '../../lib/layout/paneLayout.js';
import { CHAT_MIN_WIDTH, DOCK_MIN_WIDTH } from '../../lib/layout/sidePanels.js';

const MIN_WIDTH = 380;
// In a narrow window the dock gives way down to DOCK_MIN_WIDTH before the chat (CHAT_MIN_WIDTH) gets too narrow to read.
const maxDockWidth = () => Math.max(MIN_WIDTH, Math.round(window.innerWidth * 0.7));

interface WorkspaceDockProps {
  layout: PaneLayout;
  panes: readonly PaneId[];
  onLayout: (layout: PaneLayout) => void;
  /** `visible` is false while another tab of the same group is in front. */
  renderPane: (pane: PaneId, visible: boolean) => ReactNode;
  /**
   * Out of view (another page of the chat is in front, or Side Chat needs the room). The panes stay
   * mounted at their size, so editors keep unsaved text and nothing is laid out again on return.
   */
  hidden?: boolean;
  /** What kind of chat this is, so the menu lists what it can open. */
  kind: 'code' | 'cowork';
  /** The user picked something to open from the menu or the empty panel. */
  onOpenPane: (pane: PaneId) => void;
  /** Close the panel (what it holds is kept). */
  onClosePanel: () => void;
}

/**
 * The dock beside the chat: panes as tabs that can be dragged into splits, resized and closed.
 * Markup only; `useDockview` keeps the library and our layout model in step.
 */
export function WorkspaceDock({ layout, panes, onLayout, renderPane, hidden = false, kind, onOpenPane, onClosePanel }: WorkspaceDockProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const { hosts, visible } = useDockview(container, layout, onLayout);
  const panel = useResizablePanel({ storageKey: 'flexcrew.dock.width.v1', defaultSize: 620, min: MIN_WIDTH, max: maxDockWidth, axis: 'x', direction: -1 });
  return (
    <aside aria-label="Docked panes" inert={hidden} aria-hidden={hidden || undefined} style={{ width: panel.size, minWidth: DOCK_MIN_WIDTH, maxWidth: `calc(100% - ${CHAT_MIN_WIDTH}px)` }}
      className={cn('flex h-full min-h-0 shrink flex-col border-l border-white/[0.06] bg-surface-sidebar', hidden ? 'invisible absolute right-0 top-0 -z-10' : 'relative')}>
      <div {...panel.handleProps} aria-label="Resize docked panes" title="Drag to resize · Double-click to maximize"
        className={cn('absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none transition-colors hover:bg-brand/40 focus-visible:bg-brand/40', panel.resizing && 'bg-brand/50')} />
      <div ref={container} className={cn('flexcrew-dock min-h-0 flex-1', panes.length === 0 && 'hidden')} />
      {panes.length === 0 && <EmptyPanel kind={kind} open={panes} onPick={onOpenPane} />}
      <div className="absolute right-1 top-0 z-30 flex h-[30px] items-center gap-0.5">
        {panes.length > 0 && <AddPaneMenu kind={kind} open={panes} onPick={onOpenPane} />}
        <button type="button" onClick={onClosePanel} aria-label="Close side panel" title="Close the side panel (what is open in it is kept)"
          className="grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-white/[0.08] hover:text-white"><PanelRightClose size={16} /></button>
      </div>
      {panes.map(pane => (hosts[pane] ? createPortal(renderPane(pane, !hidden && visible[pane] !== false), hosts[pane]!, pane) : null))}
    </aside>
  );
}
