import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface CollapsibleSectionProps {
  title: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  bordered?: boolean;
  flex?: boolean;
  headerClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  icon,
  defaultOpen = true,
  bordered = false,
  flex = false,
  headerClassName,
  bodyClassName,
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={cn(
        bordered && 'border-b border-white/[0.06]',
        // Keep a stretchy section readable when taller panels (e.g. the browser) fill the sidebar; it scrolls instead.
        flex ? 'flex-1 flex flex-col min-h-[9rem] shrink' : 'shrink-0'
      )}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          'flex w-full items-center justify-between gap-2 text-left font-medium text-[13px] text-subtle-light hover:text-white bg-transparent border-0 cursor-pointer transition shrink-0',
          'px-4 py-3',
          headerClassName
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {icon}
          <span className="min-w-0 break-words">{title}</span>
        </div>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground shrink-0 transition', !open && '-rotate-90')}
        />
      </button>

      {open && (
        <div className={cn('px-4 pb-4', flex && 'flex-1 flex flex-col min-h-0 overflow-hidden', bodyClassName)}>
          {children}
        </div>
      )}
    </div>
  );
}