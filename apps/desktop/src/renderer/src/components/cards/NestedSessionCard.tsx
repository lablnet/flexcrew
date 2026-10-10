import { ChevronRight, GitBranch } from 'lucide-react';
import type { NestedSessionCardData } from '@flexcrew/core/services/sessions/nestedSession.js';
import { useNestedSessionCard } from '../../hooks/useNestedSessionCard.js';
import type { NestedSessionState } from '../../lib/nestedSession.js';

const STATUS_CLASS: Record<NestedSessionState, string> = {
  working: 'text-indigo-300',
  waiting: 'text-amber-300',
  finished: 'text-emerald-300',
  idle: 'text-subtle',
  open: 'text-subtle',
  gone: 'text-subtle',
};

/** A chat this conversation started. Shows what it is doing; a click opens it. */
export function NestedSessionCard({ card }: { card: NestedSessionCardData }) {
  const nested = useNestedSessionCard(card);
  return (
    <button
      type="button"
      onClick={nested.open}
      disabled={!nested.canOpen}
      title={nested.hint}
      aria-label={`Nested chat: ${nested.title}. ${nested.status}.`}
      data-nested-session={card.sessionName}
      data-state={nested.state}
      className={`my-3 flex w-full max-w-xl items-center gap-3 rounded-xl border border-white/[0.08] bg-surface-code px-4 py-3 text-left transition ${nested.canOpen ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default opacity-70'}`}
    >
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-white" title={nested.title}>{nested.title}</span>
      <span className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs ${STATUS_CLASS[nested.state]}`}>
        <GitBranch className={`h-3.5 w-3.5 ${nested.state === 'working' ? 'animate-pulse' : ''}`} />
        {nested.status}
      </span>
      {nested.canOpen && <ChevronRight className="h-4 w-4 shrink-0 text-subtle" />}
    </button>
  );
}
