import type { ReactNode } from 'react';
import { SidebarLayout } from '@lablnet/ui';

interface AppShellProps {
  sidebar: ReactNode;
  sidebarDisabled?: boolean;
  children: ReactNode;
}

export function AppShell({ sidebar, sidebarDisabled, children }: AppShellProps) {
  return (
    <SidebarLayout className="h-full min-h-0 overflow-hidden">
      <div className="h-full shrink-0" inert={sidebarDisabled}>{sidebar}</div>
      <div className="flex flex-1 min-w-0 min-h-0">
        {children}
      </div>
    </SidebarLayout>
  );
}
