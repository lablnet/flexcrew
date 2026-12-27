import { AlertCircle, Check, ChevronRight, Clock, Loader2 } from 'lucide-react';
import type { SubagentRow } from '../../lib/subagents.js';
import { SUBAGENT_TONE_CLASSES } from './subagentTones.js';

/**
 * A "Spawn subagent" call in the transcript, shown as the specialist it started: what it is doing
 * right now, and one click to follow it in the pane beside the chat.
 */
export function SubagentToolCard({ row, onOpen }: { row: SubagentRow; onOpen: () => void }) {
  const Icon = row.status === 'running' ? Loader2 : row.status === 'waiting' ? Clock : row.status === 'done' ? Check : AlertCircle;
  const iconColour = row.status === 'done' ? 'text-emerald-400' : row.status === 'failed' ? 'text-red-400' : 'text-brand-light';
  return (
    <div className="py-0.5">
      <button
        type="button"
        onClick={onOpen}
        data-testid="subagent-card"
        data-status={row.status}
        title="Show what this specialist is doing"
        className="group flex w-full max-w-full cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-left text-[0.8125rem] text-subtle transition hover:bg-white/[0.05] hover:text-white"
      >
        <Icon className={`h-3.5 w-3.5 shrink-0 ${iconColour} ${row.status === 'running' ? 'animate-spin' : ''}`} />
        <span className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wider ${SUBAGENT_TONE_CLASSES[row.tone]}`}>{row.role}</span>
        <span className="min-w-0 flex-1 truncate text-white/85" title={row.detail}>{row.title}</span>
        <span className="min-w-0 max-w-[45%] truncate text-2xs text-subtle" title={row.statusText}>{row.statusText}</span>
        <span className="flex shrink-0 items-center whitespace-nowrap text-2xs text-subtle-dim group-hover:text-white">View<ChevronRight className="h-3 w-3" /></span>
      </button>
    </div>
  );
}
