import type { ComponentType } from 'react';
import { cn } from '@lablnet/ui';

interface RailButtonProps {
  icon: ComponentType<{ className?: string }>;
  /** Full name: shown as a hover tooltip and used as the accessible label. */
  label: string;
  active?: boolean;
  /** Small count/dot shown on the icon's corner. */
  badge?: number;
  /** Wide mode: show the name beside the icon instead of a tooltip. */
  expanded?: boolean;
  onClick?: () => void;
}

/**
 * Icon-only rail button; the full name appears in a tooltip on hover or keyboard focus.
 * In a rail too short for every button at full height, the buttons and the space between them shrink
 * together (never below a comfortable click target), so the last one is not pushed out of the window.
 */
export function RailButton({ icon: Icon, label, active, badge, expanded, onClick }: RailButtonProps) {
  return (
    <div className={cn('group relative flex h-11 min-h-[26px] shrink py-0.5', expanded && 'w-full')}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex cursor-pointer items-center rounded-xl border-0 transition',
          expanded ? 'w-full gap-3 px-3' : 'w-10 justify-center',
          active ? 'bg-white/[0.1] text-white' : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white',
        )}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {expanded && <span className="flex-1 truncate text-left text-[0.8125rem]">{label}</span>}
        {!!badge && (
          <span className={cn('min-w-4 rounded-full bg-brand px-1 text-center text-3xs font-semibold leading-4 text-brand-on', expanded ? '' : 'absolute right-0.5 top-0.5')}>{badge}</span>
        )}
      </button>
      {!expanded && <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-surface-menu px-2.5 py-1 text-xs text-white opacity-0 shadow-lg transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 group-hover:delay-300"
      >
        {label}
      </span>}
    </div>
  );
}
