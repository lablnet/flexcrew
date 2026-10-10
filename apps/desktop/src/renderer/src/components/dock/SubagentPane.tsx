import { Bot, X } from 'lucide-react';
import { MarkdownContent } from '@flexcrew/ui';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import { useSubagentPane } from '../../hooks/useSubagentPane.js';
import { useStickToBottom } from '../../hooks/useStickToBottom.js';
import { SUBAGENT_TONE_CLASSES } from '../chat/subagentTones.js';
import { PaneHeader, PaneIcon } from './PaneFrame.js';
import { PaneWindowButton } from './PaneWindowButton.js';

interface SubagentPaneProps {
  sessionName: string | undefined;
  subagents: SubagentEntry[];
  visible: boolean;
  onClose: () => void;
  onPopOut?: () => void;
  onDockBack?: () => void;
}

const SECTION_TITLE = 'm-0 mb-1.5 text-2xs font-semibold uppercase tracking-wider text-subtle-dim';

/**
 * The chat's specialists (subagents) as a pane: pick one and follow its steps, the text it is
 * writing and its final report. Read only: a specialist works for the chat's agent, not the user.
 */
export function SubagentPane({ sessionName, subagents, visible, onClose, onPopOut, onDockBack }: SubagentPaneProps) {
  const { view, select, stop } = useSubagentPane(sessionName, subagents, visible);
  // Follows new steps and text unless the reader has scrolled up (the chat's own rule).
  const scroller = useStickToBottom([view.selected?.id, view.steps.length, view.liveText.length, view.report?.length ?? 0]);
  const { selected } = view;
  return (
    <section aria-label="Specialists" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <PaneHeader>
        <PaneIcon><Bot size={17} /></PaneIcon>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm font-semibold text-white">Specialists</h2>
          <p className="m-0 mt-0.5 truncate text-[11px] text-subtle">{view.subtitle}</p>
        </div>
        <PaneWindowButton label="specialists" onPopOut={onPopOut} onDockBack={onDockBack} />
        <button type="button" onClick={onClose} aria-label="Close specialists" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </PaneHeader>

      {!selected ? (
        <p className="m-0 p-4 text-center text-xs text-subtle">No specialists in this turn. When the agent hands parts of a task to specialists, you can follow each one here.</p>
      ) : (
        <>
          {view.rows.length > 1 && (
            <div role="tablist" aria-label="Specialists of this turn" className="flex shrink-0 flex-wrap gap-1.5 border-b border-white/[0.06] p-2">
              {view.rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  role="tab"
                  aria-selected={row.id === selected.id}
                  onClick={() => select(row.id)}
                  title={row.detail}
                  className={`flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-2xs transition ${row.id === selected.id ? 'border-brand/40 bg-brand/15 text-white' : 'border-white/[0.06] bg-white/[0.02] text-subtle hover:bg-white/[0.06] hover:text-white'}`}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${row.status === 'running' ? 'animate-pulse bg-brand-light' : row.status === 'done' ? 'bg-emerald-400' : row.status === 'failed' ? 'bg-red-400' : 'bg-subtle-dim'}`} />
                  <span className="min-w-0 truncate">{row.title}</span>
                </button>
              ))}
            </div>
          )}

          <div ref={scroller.ref} onScroll={scroller.onScroll} data-testid="subagent-pane-body" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-xs">
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wider ${SUBAGENT_TONE_CLASSES[selected.tone]}`}>{selected.role}</span>
                <span className="min-w-0 truncate text-sm font-medium text-white" title={selected.title}>{selected.title}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="m-0 min-w-0 flex-1 truncate text-2xs text-subtle" data-testid="subagent-pane-status" title={selected.statusText}>{selected.statusText}</p>
                {selected.canStop && (
                  <button type="button" onClick={() => stop(selected.id)} title="Stop this specialist. It reports nothing." className="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-red-400/30 bg-red-500/10 px-2 py-0.5 text-2xs font-medium text-red-300 transition hover:bg-red-500/20">Stop</button>
                )}
              </div>
            </div>

            <div>
              <p className={SECTION_TITLE}>Task</p>
              <p className="m-0 whitespace-pre-wrap break-words text-white/75">{view.brief}</p>
            </div>

            <div>
              <p className={SECTION_TITLE}>Steps</p>
              {view.earlierSteps && <p className="m-0 mb-1 text-2xs italic text-subtle-dim">{view.earlierSteps}</p>}
              {view.steps.length === 0 ? (
                <p className="m-0 text-subtle">{view.following ? 'No tool calls yet.' : 'It used no tools.'}</p>
              ) : (
                <ol className="m-0 flex list-none flex-col gap-1 p-0">
                  {view.steps.map((step) => (
                    <li key={step.key} data-testid="subagent-step" className="flex min-w-0 items-baseline gap-2">
                      <span className="shrink-0 font-mono text-2xs text-subtle-dim">{step.time}</span>
                      <span className="min-w-0 break-words font-mono text-white/80">{step.label}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {view.liveText && (
              <div>
                <p className={SECTION_TITLE}>Writing now</p>
                <p className="m-0 whitespace-pre-wrap break-words text-white/75" data-testid="subagent-live-text">{view.liveText}</p>
              </div>
            )}

            {view.report !== null && (
              <div>
                <p className={SECTION_TITLE}>Report</p>
                <div data-testid="subagent-report"><MarkdownContent content={view.report} className="text-xs" /></div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
