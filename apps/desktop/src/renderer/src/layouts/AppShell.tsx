import type { ReactNode } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { SidebarLayout } from '@lablnet/ui';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  children: ReactNode;
}

export function AppShell({
  sidebar,
  sidebarCollapsed,
  onExpandSidebar,
  children,
}: AppShellProps) {
  return (
    <SidebarLayout className="h-full min-h-0 overflow-hidden">
      {sidebar}

      <div className="flex flex-1 min-w-0 min-h-0 relative">
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={onExpandSidebar}
            title="Show sidebar"
            className="absolute left-2 top-3 z-20 p-1.5 rounded-lg ring-1 ring-white/[0.08] bg-[#141416]/90 backdrop-blur text-muted-foreground hover:text-white hover:bg-white/[0.06] border-0 cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
        {children}
      </div>
    </SidebarLayout>
  );
}