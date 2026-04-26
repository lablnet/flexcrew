import type { ReactNode } from 'react';
import { SidebarLayout } from '@lablnet/ui';

interface AppShellProps {
  sidebar: ReactNode;
  children: ReactNode;
}

export function AppShell({ sidebar, children }: AppShellProps) {
  return (
    <SidebarLayout className="h-full min-h-0 overflow-hidden">
      {sidebar}
      <div className="flex flex-1 min-w-0 min-h-0">
        {children}
      </div>
    </SidebarLayout>
  );
}