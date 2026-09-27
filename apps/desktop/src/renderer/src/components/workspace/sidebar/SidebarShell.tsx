import type { ReactNode } from 'react';
import { RIGHT_SIDEBAR_MIN_WIDTH } from '../../../lib/layout/sidePanels.js';
import { PanelRightClose, PanelRightOpen, X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useSidebarCollapse } from '../../../hooks/useSidebarCollapse.js';
import { useResizablePanel } from '../../../hooks/useResizablePanel.js';

interface SidebarShellProps {
  children: ReactNode;
  title?: string;
  className?: string;
  headerActions?: ReactNode;
  /** Opens the sidebar for this view when it turns true (e.g. the agent opened the browser). */
  autoExpand?: boolean;
  /**
   * Makes the open sidebar resizable from its left edge. The width is remembered
   * under `storageKey`, so different contents (e.g. with the browser open) can keep
   * their own width.
   */
  resizable?: { storageKey: string; defaultWidth: number };
}

/** Narrowest open sidebar, and the room always left for the conversation. */
const MIN_WIDTH = 280;
const MIN_MAIN_WIDTH = 360;

/** Fixed-width or user-resizable open sidebar frame. */
function OpenSidebarFrame({
  resizable,
  className,
  children,
}: {
  resizable?: { storageKey: string; defaultWidth: number };
  className?: string;
  children: ReactNode;
}) {
  const panel = useResizablePanel({
    storageKey: resizable?.storageKey ?? 'flexcrew.rightSidebar.width',
    defaultSize: resizable?.defaultWidth ?? 320,
    min: MIN_WIDTH,
    max: maxSidebarWidth,
    axis: 'x',
    direction: -1,
  });
  return (
    <aside
      key="open"
      style={resizable ? { width: panel.size, minWidth: RIGHT_SIDEBAR_MIN_WIDTH } : { minWidth: RIGHT_SIDEBAR_MIN_WIDTH }}
      className={cn(
        'animate-slide-in-right relative flex h-full min-h-0 shrink select-none flex-col border-l border-white/[0.06] bg-surface-elevated text-white',
        !resizable && 'w-80',
        className
      )}
    >
      {resizable && (
        <div
          {...panel.handleProps}
          aria-label="Resize side panel"
          title="Drag to resize · Double-click to maximize"
          className={cn(
            'absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none transition-colors',
            'hover:bg-brand/40 focus-visible:bg-brand/40',
            panel.resizing && 'bg-brand/50'
          )}
        />
      )}
      {children}
    </aside>
  );
}

/** Leave the conversation (and the app's left rail) usable however wide the sidebar gets. */
function maxSidebarWidth(): number {
  return Math.max(MIN_WIDTH, window.innerWidth - MIN_MAIN_WIDTH - 60);
}

/**
 * Right-hand context panel. Starts closed so the conversation gets the full width;
 * a one-time hint explains what it holds and can be dismissed for good.
 */
export function SidebarShell({ children, title, className, headerActions, autoExpand = false, resizable }: SidebarShellProps) {
  const { collapsed, setCollapsed, showHint, dismissHint } = useSidebarCollapse(autoExpand);

  if (collapsed) {
    return (
      <aside
        key="collapsed"
        className={cn('relative z-40 flex h-full min-h-0 w-11 shrink-0 select-none flex-col items-center py-3 text-white', className)}
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Open sidebar"
          aria-label="Open sidebar"
          className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.06] hover:text-white"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
        {showHint && (
          <div role="status" className="absolute right-3 top-14 z-50 w-64 rounded-xl border border-white/10 bg-surface-menu p-3.5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <p className="m-0 text-sm font-medium text-white">Side panel is closed</p>
              <button type="button" onClick={dismissHint} aria-label="Dismiss hint"
                className="cursor-pointer rounded-md border-0 bg-transparent p-0.5 text-subtle hover:text-white"><X className="h-3.5 w-3.5" /></button>
            </div>
            <p className="mb-3 mt-1 text-xs leading-relaxed text-subtle">Progress, files and the browser live here. Open it any time with the button on the right.</p>
            <button type="button" onClick={dismissHint}
              className="cursor-pointer rounded-lg border-0 bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-white hover:bg-white/[0.14]">Got it, don’t show again</button>
          </div>
        )}
        {title && (
          <span
            className="mt-6 text-xs font-medium tracking-wide text-subtle"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            {title}
          </span>
        )}
      </aside>
    );
  }

  return (
    <OpenSidebarFrame resizable={resizable} className={className}>
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-2">
        <span className="max-w-[160px] truncate text-xs font-medium text-subtle">{title || 'Sidebar'}</span>
        <div className="flex items-center gap-1">
          {headerActions}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle transition hover:bg-white/[0.06] hover:text-white"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </OpenSidebarFrame>
  );
}
