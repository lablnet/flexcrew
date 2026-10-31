import type { ReactNode } from 'react';
import { cn } from '@lablnet/ui';

export const SHELL_RAIL_WIDTH = 56;
export const SHELL_RAIL_WIDE_WIDTH = 176;

export interface ShellRailFrameProps {
  expanded: boolean;
  label?: string;
  topPaddingClass?: string;
  children: ReactNode;
}

/**
 * Shared left icon-rail container matching desktop's ShellRail geometry and surface tokens.
 * Hosts populate it with `RailButton` items and dividers.
 */
export function ShellRailFrame({ expanded, label = 'Workspaces', topPaddingClass = 'pt-3', children }: ShellRailFrameProps) {
  return (
    <aside
      aria-label={label}
      style={{ width: expanded ? SHELL_RAIL_WIDE_WIDTH : SHELL_RAIL_WIDTH }}
      className={cn(
        'flex h-full shrink-0 select-none flex-col gap-1 border-r border-white/[0.06] bg-surface-sidebar pb-3 transition-[width] duration-150',
        topPaddingClass,
        expanded ? 'items-stretch px-2' : 'items-center',
      )}
    >
      {children}
    </aside>
  );
}

export function ShellRailDivider({ expanded }: { expanded: boolean }) {
  return <div className={cn('my-1 h-px bg-white/[0.08]', expanded ? 'mx-2' : 'w-6')} />;
}
