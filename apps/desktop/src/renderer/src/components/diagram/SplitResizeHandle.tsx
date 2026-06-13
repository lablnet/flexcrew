import type { PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@lablnet/ui';

interface SplitResizeHandleProps {
  ariaLabel: string;
  isResizing: boolean;
  onPointerDown: (e: ReactPointerEvent) => void;
  onDoubleClick: () => void;
}

export function SplitResizeHandle({
  ariaLabel,
  isResizing,
  onPointerDown,
  onDoubleClick,
}: SplitResizeHandleProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      title="Drag to resize, double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      className={cn(
        'group relative z-20 w-1.5 shrink-0 cursor-col-resize select-none bg-white/[0.04] hover:bg-indigo-500/40 transition-colors',
        isResizing && 'bg-indigo-500/60',
      )}
    >
      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-white/[0.08] group-hover:bg-indigo-300/70" />
    </div>
  );
}
