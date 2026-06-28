import { Globe } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface BrowserToggleButtonProps {
  open: boolean;
  onToggle: () => void;
}

/** Side-panel header button that shows or hides the embedded browser. */
export function BrowserToggleButton({ open, onToggle }: BrowserToggleButtonProps) {
  const label = open ? 'Hide browser' : 'Open browser';
  return (
    <button
      type="button"
      onClick={onToggle}
      title={label}
      aria-label={label}
      aria-pressed={open}
      className={cn(
        'cursor-pointer rounded-md border-0 p-1 transition',
        open ? 'bg-brand/20 text-brand-light' : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
      )}
    >
      <Globe className="h-4 w-4" />
    </button>
  );
}
