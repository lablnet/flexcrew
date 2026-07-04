import { AlertCircle } from 'lucide-react';

interface InlineErrorProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

/** Friendly in-place error with an optional retry, instead of bare red text. */
export function InlineError({ title = 'Something went wrong', message, onRetry, retryLabel = 'Try again' }: InlineErrorProps) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-4">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-medium text-white">{title}</p>
        <p className="mb-0 mt-1 break-words text-xs leading-relaxed text-subtle">{message}</p>
        {onRetry && (
          <button type="button" onClick={onRetry}
            className="mt-3 cursor-pointer rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/[0.06]">
            {retryLabel}
          </button>
        )}
      </div>
    </div>
  );
}
