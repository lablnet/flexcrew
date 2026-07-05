import { Sparkles, X } from 'lucide-react';
import { CodeItButton } from './CodeItButton.js';

interface DesignHandoffBannerProps {
  summary: string;
  busy: boolean;
  disabledReason: string | null;
  error: string | null;
  onCodeIt: () => void;
  onDismissError: () => void;
}

/** Call to action under the design chat: shown once the design has content and the agent is idle. */
export function DesignHandoffBanner({ summary, busy, disabledReason, error, onCodeIt, onDismissError }: DesignHandoffBannerProps) {
  return (
    <div className="mx-3 mb-2 rounded-2xl border border-brand/30 bg-brand/10 p-3">
      <div className="flex items-start gap-2.5">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs font-semibold text-white">Ready to build it?</p>
          <p className="m-0 mt-0.5 text-2xs text-muted-foreground">
            {summary ? `${summary}. ` : ''}Opens Code mode and asks which framework to use.
          </p>
        </div>
        <CodeItButton busy={busy} disabledReason={disabledReason} onClick={onCodeIt} />
      </div>
      {error && (
        <div className="mt-2 flex items-start gap-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-2xs text-red-300">
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" onClick={onDismissError} aria-label="Dismiss" className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-red-300">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
