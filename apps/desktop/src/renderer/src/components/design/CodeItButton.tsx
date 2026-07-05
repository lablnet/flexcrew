import { Code2, Loader2 } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface CodeItButtonProps {
  busy: boolean;
  disabledReason: string | null;
  onClick: () => void;
  /** Larger variant used for the call to action in the chat column. */
  size?: 'sm' | 'lg';
}

/** Prominent "turn this design into a real app" action. Purely presentational. */
export function CodeItButton({ busy, disabledReason, onClick, size = 'sm' }: CodeItButtonProps) {
  const disabled = busy || !!disabledReason;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabledReason ?? 'Open Code mode and build this design as a real app'}
      className={cn(
        'group inline-flex shrink-0 items-center whitespace-nowrap justify-center gap-2 rounded-xl border-0 font-semibold text-brand-on transition',
        'bg-gradient-to-r from-brand to-brand-light shadow-lg shadow-brand/30',
        size === 'lg' ? 'px-4 py-2.5 text-sm' : 'px-3.5 py-1.5 text-xs',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:brightness-110 hover:shadow-brand/50 active:scale-[0.98]',
      )}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Code2 className="h-4 w-4 transition-transform group-hover:-rotate-6" />}
      {busy ? 'Opening Code…' : 'Code it'}
    </button>
  );
}
