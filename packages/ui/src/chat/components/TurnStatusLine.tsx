import { Loader2 } from 'lucide-react';

interface TurnStatusLineProps {
  /** Elapsed or final time text from `useTurnTimer`, or null when there is none. */
  timer: { running: boolean; text: string } | null;
  /** What the agent is doing right now; hidden while a reply streams in. */
  status?: string;
}

/**
 * The line under the transcript: "Working… · 12s" with a spinner while a turn runs, then a
 * quiet "Took 1m 05s" once it has finished.
 */
export function TurnStatusLine({ timer, status }: TurnStatusLineProps) {
  if (!timer) return null;
  if (!timer.running) {
    return <div className="px-2 py-2 text-[11px] text-subtle/80" data-testid="turn-duration">{timer.text}</div>;
  }
  return (
    <div className="flex items-center gap-2 px-2 py-3 text-xs text-subtle" role="status" data-testid="turn-timer">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-light" aria-hidden="true" />
      {status !== undefined && <span>{status || 'Working...'}</span>}
      <span className="tabular-nums text-subtle/80" aria-label={`Elapsed ${timer.text}`}>
        {status !== undefined ? '· ' : ''}{timer.text}
      </span>
    </div>
  );
}
