import { AlarmClock } from 'lucide-react';
import type { PendingWakeUp } from '@flexcrew/core/services/agent/wakeUps.js';
import { useWakeUp } from '../../hooks/useWakeUp.js';

/**
 * Shown while the open chat's agent has asked to be woken later. The chat is free meanwhile;
 * Cancel drops the wake-up, so nothing starts by itself. It sits under the chat header, so the
 * chat's title and header buttons stay usable for as long as it shows.
 */
export function WakeUpBanner({ wakeUp, sessionName }: { wakeUp: PendingWakeUp | null | undefined; sessionName?: string }) {
  const { view, cancel } = useWakeUp(sessionName, wakeUp);
  if (!view) return null;
  return (
    <div role="status" aria-label="Wake-up" className="fixed left-1/2 top-16 z-40 flex max-w-[min(92vw,720px)] -translate-x-1/2 items-center gap-3 rounded-xl border border-brand/30 bg-surface-menu px-4 py-2.5 shadow-xl">
      <AlarmClock className="h-4 w-4 shrink-0 text-brand-lighter" />
      <p className="m-0 min-w-0 flex-1 text-xs leading-relaxed text-white">
        {view.title}
        <span className="block truncate text-subtle" title={view.fullNote}>{view.note}</span>
      </p>
      <button type="button" onClick={cancel} title="Drop this wake-up. The agent will not continue by itself." className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/[0.12]">Cancel</button>
    </div>
  );
}
