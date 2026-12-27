import { X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DictationStripProps } from '../../../hooks/useComposerDictation.js';
import { VOICE_SETUP_ACTION_LABELS } from '../../../lib/voice/voiceSetup.js';

interface DictationStatusStripProps extends DictationStripProps {
  className?: string;
  /** Tighter layout for small composers (Side Chat, Desktop Crew). */
  compact?: boolean;
  /** Show every word said so far on as many lines as it needs (the Flex Pilot bar), not one cut-off line. */
  wrap?: boolean;
}

const dismissClass = 'shrink-0 border-0 bg-transparent p-0.5 text-subtle hover:text-white cursor-pointer';

/**
 * Presentational dictation status: live interim text / listening indicator, a dismissible error,
 * or (before recording) why voice cannot work yet, with buttons that fix it.
 */
export function DictationStatusStrip({
  listening,
  transcribing,
  interimText,
  error,
  onDismissError,
  setup,
  onSetupAction,
  onDismissSetup,
  className,
  compact = false,
  wrap = false,
}: DictationStatusStripProps) {
  const boxClass = cn(
    'rounded-xl border border-white/[0.08] bg-white/[0.03]',
    compact ? 'px-2 py-1 text-[10px]' : 'mb-2 px-3 py-1.5 text-xs',
    className
  );

  if (setup && !listening) {
    return (
      <div role="alert" className={boxClass}>
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-amber-200">{setup.message}</span>
          <button type="button" onClick={onDismissSetup} className={dismissClass} aria-label="Dismiss voice notice">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {setup.actions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {setup.actions.map((action) => (
              <button key={action} type="button" onClick={() => onSetupAction?.(action)}
                className="cursor-pointer whitespace-nowrap rounded-lg border border-white/15 bg-transparent px-2 py-0.5 text-subtle-light transition hover:bg-white/[0.06] hover:text-white">
                {VOICE_SETUP_ACTION_LABELS[action]}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!listening && !interimText && !error && !transcribing) return null;
  return (
    <div role={error ? 'alert' : 'status'} className={cn('flex justify-between gap-2', wrap ? 'items-start' : 'items-center', boxClass)}>
      {error ? (
        <span className="min-w-0 text-rose-300">{error}</span>
      ) : (
        <span className={cn('flex min-w-0 gap-2 text-subtle', wrap ? 'items-start' : 'items-center')}>
          {listening && <span className={cn('h-2 w-2 shrink-0 rounded-full bg-red-400 animate-pulse', wrap && 'mt-1')} />}
          <span className={wrap ? 'min-w-0 whitespace-pre-wrap break-words' : 'truncate'} title={wrap ? undefined : interimText || undefined}>
            {interimText || (transcribing ? 'Transcribing…' : 'Listening — keep typing anytime…')}
          </span>
        </span>
      )}
      {error && (
        <button type="button" onClick={onDismissError} className={dismissClass} aria-label="Dismiss voice notice">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
