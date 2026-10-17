import type { ComponentType, ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@lablnet/ui';
import { cn } from '@lablnet/ui';

const SIZES = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl' } as const;

interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Accent tile shown beside the title. */
  icon?: ComponentType<{ className?: string }>;
  size?: keyof typeof SIZES;
  children: ReactNode;
  /** Primary actions, right-aligned. Put the dismissive action first and the main action last. */
  footer?: ReactNode;
  /** Optional action pinned to the left of the footer (e.g. Cancel when the right side has Back/Next). */
  footerStart?: ReactNode;
}

/**
 * One dialog layout for the whole app: header (optional icon, title, description), body, and a footer
 * with a fixed order, so every dialog places its actions in the same spot.
 */
export function AppDialog({ open, onOpenChange, title, description, icon: Icon, size = 'md', children, footer, footerStart }: AppDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(SIZES[size], 'max-h-[85vh] gap-5 overflow-y-auto border-white/10 bg-surface-elevated text-white')}>
        <DialogHeader>
          <div className="flex items-center gap-3 text-left">
            {Icon && <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10"><Icon className="h-5 w-5 text-brand-lighter" /></div>}
            <div className="min-w-0">
              <DialogTitle>{title}</DialogTitle>
              {description && <DialogDescription className="text-muted-foreground">{description}</DialogDescription>}
            </div>
          </div>
        </DialogHeader>
        <div className="min-w-0">{children}</div>
        {(footer || footerStart) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">{footerStart}</div>
            <div className="flex flex-wrap items-center justify-end gap-2">{footer}</div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
