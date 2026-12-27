import { Fragment, type ComponentType } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@lablnet/ui';
import { useContextMenu } from '../../hooks/useContextMenu.js';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  danger?: boolean;
  disabled?: boolean;
  /** Shown as a tooltip, e.g. why an item is disabled. */
  title?: string;
  /** Shows a check mark for toggles and radio-style choices. */
  checked?: boolean;
  /** Draws a divider above this item to group related actions. */
  separatorBefore?: boolean;
  /** Short muted text on the right, e.g. a keyboard shortcut or status. */
  hint?: string;
  onSelect: () => void;
}

interface ContextMenuProps {
  /** Viewport coordinates to anchor the menu at (cursor or button corner). */
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  label?: string;
}

/** Small popup menu anchored at a point and kept inside the window. Arrow keys move, Enter picks, Esc closes. */
export function ContextMenu({ x, y, items, onClose, label = 'Actions' }: ContextMenuProps) {
  const { ref, position, onKeyDown } = useContextMenu(x, y, onClose);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      style={{ left: position.left, top: position.top }}
      className="animate-pop-in fixed z-[70] min-w-44 rounded-xl border border-white/10 bg-surface-menu p-1 shadow-xl"
    >
      {items.map(({ id, label: text, icon: Icon, danger, disabled, title, checked, separatorBefore, hint, onSelect }) => (
        <Fragment key={id}>
          {separatorBefore && <div role="separator" className="mx-1 my-1 h-px bg-white/10" />}
          <button
            type="button"
            role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={checked}
            disabled={disabled}
            title={title}
            onClick={() => { onClose(); onSelect(); }}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-[0.8125rem] transition',
              'hover:bg-white/[0.07] focus-visible:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
              danger ? 'text-red-400' : 'text-white',
            )}
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" />}
            <span className="min-w-0 flex-1 truncate">{text}</span>
            {hint && <span className="shrink-0 text-1xs text-subtle-dim">{hint}</span>}
            {checked !== undefined && (
              <Check className={cn('h-3.5 w-3.5 shrink-0 text-brand-light', !checked && 'invisible')} />
            )}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
