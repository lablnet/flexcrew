import type { ReactNode } from 'react';

interface SidebarShellProps {
  children: ReactNode;
}

export function SidebarShell({ children }: SidebarShellProps) {
  return (
    <aside className="w-80 border-l border-white/[0.06] bg-surface-elevated flex flex-col h-full min-h-0 overflow-y-auto shrink-0 select-none text-white">
      {children}
    </aside>
  );
}