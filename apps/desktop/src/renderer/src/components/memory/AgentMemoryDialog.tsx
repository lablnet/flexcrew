import { Brain, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { AppDialog, InlineError } from '@flexcrew/ui';
import { useAgentMemory } from '../../hooks/useAgentMemory.js';

/**
 * The notes the agent keeps between chats of the open chat's project. Read and delete only: the
 * agent is the one that writes them.
 */
export function AgentMemoryDialog({ open, onClose, sessionName }: { open: boolean; onClose: () => void; sessionName: string | undefined }) {
  const memory = useAgentMemory(open, sessionName);
  return (
    <AppDialog open={open} onOpenChange={next => { if (!next) onClose(); }} title="Agent memory" description={memory.summary} icon={Brain} size="lg">
      <div aria-label="Agent memory" className="flex flex-col gap-4">
        {memory.error && <InlineError message={memory.error} />}
        {memory.groups.length === 0 && !memory.loading && !memory.error && (
          <p className="m-0 text-xs leading-relaxed text-subtle">
            When you correct the agent or tell it how you like to work, it can save a short note and use it in later chats of this project. Turn this off in Settings → Preferences → “Let the agent remember between chats”.
          </p>
        )}
        {memory.groups.map(group => (
          <section key={group.type}>
            <h3 className="m-0 text-xs font-semibold text-white">{group.title}</h3>
            <p className="m-0 mb-1.5 text-2xs text-subtle">{group.hint}</p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {group.rows.map(row => {
                const shown = memory.expanded === row.name;
                return (
                  <li key={row.name} data-testid="memory-note" className="rounded-lg border border-white/[0.06] bg-white/[0.02]">
                    <div className="flex items-center gap-2 px-2 py-1.5">
                      <button type="button" onClick={() => memory.toggle(row.name)} aria-expanded={shown} title={shown ? 'Hide the note' : 'Show the note'}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-white">
                        {shown ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-subtle" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-subtle" />}
                        <span className="min-w-0 flex-1 truncate text-xs" title={row.description}>{row.description}</span>
                      </button>
                      {row.written && <span className="shrink-0 whitespace-nowrap text-2xs text-subtle-dim">{row.written}</span>}
                      <button type="button" onClick={() => memory.remove(row.name)} aria-label={`Delete the note ${row.name}`} title="Delete this note. The agent will no longer know it."
                        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-red-500/20 hover:text-red-400">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {shown && (
                      <div className="border-t border-white/[0.06] px-3 py-2">
                        <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-white/80">{row.content}</p>
                        <p className="m-0 mt-1.5 truncate font-mono text-2xs text-subtle-dim" title={row.name}>{row.name}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </AppDialog>
  );
}
