import { Lightbulb } from 'lucide-react';
import type { SuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import { useSuggestedTask, type SuggestedTaskState } from '../../hooks/useSuggestedTask.js';

const button = 'cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1]';
const DONE: Record<Exclude<SuggestedTaskState, 'open' | 'here'>, string> = {
  started: 'Opened in a new chat. Press Send there to start it.',
  dismissed: 'Dismissed',
};

/** A follow-up the assistant suggests. Nothing starts until the user picks where it should run. */
export function SuggestedTaskCard({ task }: { task: SuggestedTask }) {
  const card = useSuggestedTask(task);
  return (
    <section aria-label="Suggested task" className={`my-3 rounded-xl border border-white/[0.08] bg-surface-code p-4 ${card.state === 'open' ? '' : 'opacity-60'}`}>
      <header className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" />
        <h4 className="m-0 min-w-0 flex-1 truncate text-sm font-medium text-white">{task.title}</h4>
        <span className="text-2xs text-subtle">Suggested task</span>
      </header>
      <p className="m-0 mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-subtle">{task.prompt}</p>
      {card.state === 'open' ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" onClick={card.startNew} title={task.worktree ? 'Open a new chat in its own worktree with this task ready to send' : 'Open a new chat with this task ready to send'} className={button}>
            Start in a new chat
          </button>
          <button type="button" onClick={card.doHere} title={card.here.title} className={button}>{card.here.label}</button>
          <button type="button" onClick={card.dismiss} className={button}>Dismiss</button>
        </div>
      ) : (
        <p className="m-0 mt-3 text-2xs text-subtle">{card.state === 'here' ? card.here.done : DONE[card.state]}</p>
      )}
    </section>
  );
}
