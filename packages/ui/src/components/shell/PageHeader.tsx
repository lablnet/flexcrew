import type { ComponentType, ReactNode } from 'react';
import { cn } from '@lablnet/ui';

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  /** Pane headers show an accent tile with this icon; page headers do not. */
  icon?: ComponentType<{ className?: string }>;
  /** Right-aligned controls. */
  actions?: ReactNode;
  /** "page": large title for full pages. "pane": compact title for split panes. */
  variant?: 'page' | 'pane';
}

/**
 * Shared header for pages and panes: title, optional subtitle and actions, and a window drag region
 * (interactive children stay clickable; see .app-drag in index.css).
 */
export function PageHeader({ title, subtitle, icon: Icon, actions, variant = 'page' }: PageHeaderProps) {
  const page = variant === 'page';
  return (
    <header className={cn('app-drag flex shrink-0 items-center justify-between gap-4', page ? 'px-8 pb-4 pt-8' : 'border-b border-white/[0.06] px-4 py-3')}>
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand"><Icon className="h-4 w-4 text-brand-on" /></div>
        )}
        <div className="min-w-0">
          <h1 className={cn('m-0 truncate font-semibold text-white', page ? 'text-2xl tracking-tight' : 'text-sm')}>{title}</h1>
          {subtitle && <p className={cn('m-0 truncate text-subtle', page ? 'mt-1 text-sm' : 'text-2xs')}>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}
