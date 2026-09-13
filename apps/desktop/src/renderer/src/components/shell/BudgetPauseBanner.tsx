import { PauseCircle } from 'lucide-react';
import { useBudgetPause } from '../../hooks/useBudgetPause.js';

const button = 'cursor-pointer rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/[0.12] disabled:cursor-default disabled:opacity-50';

/**
 * Shown while the open chat is held at a spending limit. Nothing is lost while it shows: the
 * current task waits, and queued messages stay queued.
 */
export function BudgetPauseBanner({ pause, sessionName }: { pause: { message: string } | null; sessionName?: string }) {
  const actions = useBudgetPause(sessionName);
  if (!pause) return null;
  return (
    <div role="alert" className="fixed left-1/2 top-3 z-40 flex max-w-[min(92vw,720px)] -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-400/30 bg-surface-menu px-4 py-2.5 shadow-xl">
      <PauseCircle className="h-4 w-4 shrink-0 text-amber-300" />
      <p className="m-0 min-w-0 flex-1 text-xs leading-relaxed text-white">
        {pause.message} <span className="text-subtle">Your work and queued messages are kept.</span>
        {actions.error && <span className="block text-amber-300">{actions.error}</span>}
      </p>
      <button type="button" onClick={actions.resume} disabled={actions.busy} title="Continue this chat past the limit, until it is reached again" className={button}>Resume</button>
      <button type="button" onClick={actions.raise} disabled={actions.busy} title="Double the limit in Settings and continue" className={button}>Raise limit</button>
    </div>
  );
}
