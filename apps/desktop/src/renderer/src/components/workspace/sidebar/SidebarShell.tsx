import { useState, type ReactNode } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface SidebarShellProps {
  children: ReactNode;
  title?: string;
  className?: string;
  headerActions?: ReactNode;
}

export function SidebarShell({ children, title, className, headerActions }: SidebarShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <aside
        className={cn(
          'w-11 shrink-0 border-l border-white/[0.06] bg-surface-elevated flex flex-col items-center h-full min-h-0 select-none text-white py-3',
          className
        )}
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Open sidebar"
          aria-label="Open sidebar"
          className="p-1.5 rounded-lg text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
        {title && (
          <span
            className="mt-6 text-xs text-subtle font-medium tracking-wide"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            {title}
          </span>
        )}
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        'w-80 border-l border-white/[0.06] bg-surface-elevated flex flex-col h-full min-h-0 shrink-0 select-none text-white relative',
        className
      )}
    >
      <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-white/[0.06] bg-white/[0.02]">
        <span className="text-xs font-medium text-subtle truncate max-w-[160px]">
          {title || 'Sidebar'}
        </span>
        <div className="flex items-center gap-1">
          {headerActions}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="p-1 rounded-md text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
        {children}
      </div>
    </aside>
  );
}
