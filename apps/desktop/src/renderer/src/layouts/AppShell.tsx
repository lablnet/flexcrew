import type { ReactNode } from 'react';
import { SidebarLayout } from '@lablnet/ui';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarDisabled?: boolean;
  children: ReactNode;
}

export function AppShell({ sidebar, sidebarDisabled, children }: AppShellProps) {
  return (
    <SidebarLayout className="h-full min-h-0 overflow-hidden bg-surface-sidebar">
      <div className="h-full shrink-0" inert={sidebarDisabled}>{sidebar}</div>
      {/* Content floats as a rounded panel on the sidebar tone, giving the calm inset look of modern desktop apps. */}
      <div className="flex flex-1 min-w-0 min-h-0 my-2 mr-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-canvas shadow-sm">
        {children}
      </div>
    </SidebarLayout>
  );
}
