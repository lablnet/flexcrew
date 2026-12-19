import { X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DictationStripProps } from '../../../hooks/useComposerDictation.js';

interface DictationStatusStripProps extends DictationStripProps {
  className?: string;
  /** Tighter layout for small composers (Side Chat, Desktop Crew). */
  compact?: boolean;
  /** Show every word said so far on as many lines as it needs (the Flex Pilot bar), not one cut-off line. */
  wrap?: boolean;
}

/** Presentational dictation status: live interim text / listening indicator, or a dismissible error. */
export function DictationStatusStrip({
  listening,
  transcribing,
  interimText,
  error,
  onDismissError,
  className,
  compact = false,
  wrap = false,
}: DictationStatusStripProps) {
  if (!listening && !interimText && !error && !transcribing) return null;
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={cn(
        'flex justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03]',
        wrap ? 'items-start' : 'items-center',
        compact ? 'px-2 py-1 text-[10px]' : 'mb-2 px-3 py-1.5 text-xs',
        className
      )}
    >
      {error ? (
        <span className="text-rose-300">{error}</span>
      ) : (
        <span className={cn('flex min-w-0 gap-2 text-subtle', wrap ? 'items-start' : 'items-center')}>
          {listening && <span className={cn('h-2 w-2 shrink-0 rounded-full bg-red-400 animate-pulse', wrap && 'mt-1')} />}
          <span className={wrap ? 'min-w-0 whitespace-pre-wrap break-words' : 'truncate'} title={wrap ? undefined : interimText || undefined}>
            {interimText || (transcribing ? 'Transcribing…' : 'Listening — keep typing anytime…')}
          </span>
        </span>
      )}
      {error && (
        <button
          type="button"
          onClick={onDismissError}
          className="border-0 bg-transparent p-0.5 text-subtle hover:text-white cursor-pointer"
          aria-label="Dismiss voice notice"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
