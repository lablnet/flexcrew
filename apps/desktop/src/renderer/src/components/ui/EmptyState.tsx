import type { ComponentType, ReactNode } from 'react';
import { cn } from '@lablnet/ui';

interface EmptyStateProps {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  /** Tighter spacing for use inside small panels. */
  compact?: boolean;
}

/** One consistent "nothing here yet" block for lists and panels. */
export function EmptyState({ icon: Icon, title, hint, action, compact }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'px-3 py-6' : 'px-6 py-16')}>
      {Icon && <Icon className={cn('mb-3 text-subtle-dim', compact ? 'h-6 w-6' : 'h-9 w-9')} />}
      <p className={cn('m-0 font-medium text-white', compact ? 'text-xs' : 'text-sm')}>{title}</p>
      {hint && <p className={cn('mb-0 mt-1 max-w-xs leading-relaxed text-subtle', compact ? 'text-2xs' : 'text-xs')}>{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
