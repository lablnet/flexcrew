import type { ComponentType, ReactNode } from 'react';
import { cn } from '@lablnet/ui';

interface SidebarNavItemProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
  /** Optional trailing content such as a count badge. */
  trailing?: ReactNode;
  onClick?: () => void;
}

/** One quiet navigation row. Shared by every sidebar section so spacing and states stay identical. */
export function SidebarNavItem({ icon: Icon, label, active, trailing, onClick }: SidebarNavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex w-full items-center gap-2.5 rounded-lg border-0 px-2.5 py-1.5 text-left text-[0.8125rem] transition cursor-pointer',
        active ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white',
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-subtle group-hover:text-white')} />
      <span className="flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

export function CountBadge({ value }: { value: number }) {
  return <span className="rounded-full bg-white/[0.08] px-1.5 text-2xs tabular-nums text-subtle">{value}</span>;
}
