import { Lightbulb } from 'lucide-react';
import type { SuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import { useSuggestedTask } from '../../hooks/useSuggestedTask.js';
import { NestedSessionCard } from './NestedSessionCard.js';

const button = 'cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1] disabled:cursor-default disabled:opacity-60';
/** A follow-up the assistant suggests. Nothing starts until the user picks where it should run. */
export function SuggestedTaskCard({ task }: { task: SuggestedTask }) {
  const card = useSuggestedTask(task);
  const choosing = card.state === 'open' || card.state === 'starting';
  return (
    <section aria-label="Suggested task" className={`my-3 rounded-xl border border-white/[0.08] bg-surface-code p-4 ${choosing || card.nested ? '' : 'opacity-60'}`}>
      <header className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" />
        <h4 className="m-0 min-w-0 flex-1 truncate text-sm font-medium text-white" title={task.title}>{task.title}</h4>
        <span className="shrink-0 whitespace-nowrap text-2xs text-subtle">Suggested task</span>
      </header>
      <p className="m-0 mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-subtle">{task.prompt}</p>
      {card.error && <p role="alert" className="m-0 mt-2 text-2xs text-amber-300">{card.error}</p>}
      {choosing ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" onClick={card.startNew} disabled={card.state === 'starting'} title={task.worktree ? 'Start this task now in a chat of its own, in its own worktree. It works in the background under this chat.' : 'Start this task now in a chat of its own. It works in the background under this chat.'} className={button}>
            {card.state === 'starting' ? 'Starting…' : 'Start in a new chat'}
          </button>
          {card.canDoHere && <button type="button" onClick={card.doHere} disabled={card.state === 'starting'} title={card.here.title} className={button}>{card.here.label}</button>}
          <button type="button" onClick={card.dismiss} disabled={card.state === 'starting'} className={button}>Dismiss</button>
        </div>
      ) : (
        <>
          <p className="m-0 mt-3 text-2xs text-subtle">{card.doneText}</p>
          {card.nested && <NestedSessionCard card={card.nested} />}
        </>
      )}
    </section>
  );
}
