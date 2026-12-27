import { cn } from '@lablnet/ui';
import { Check, ChevronDown, Loader2, X } from 'lucide-react';
import type { ToolOutputItem } from '@flexcrew/client/types/chat.js';
import { useToolRunGroup } from '../hooks/useToolRunGroup.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';

interface ToolRunGroupProps {
  steps: ToolOutputItem[];
  compact?: boolean;
}

/** Several tool steps in a row as one line ("Read 6 files, searched 3 times"), opened on click. */
export function ToolRunGroup({ steps, compact = false }: ToolRunGroupProps) {
  const { summary, expanded, current, toggle } = useToolRunGroup(steps);
  const running = Boolean(summary.running);
  return (
    <div className={cn('py-0.5', compact && 'px-1')}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        title={summary.text}
        className="group flex max-w-full cursor-pointer select-none items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left text-[0.8125rem] text-subtle transition hover:text-white"
      >
        {running ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" />
        ) : summary.failed > 0 ? (
          <X className="h-3.5 w-3.5 shrink-0 text-red-400" />
        ) : (
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        )}
        <span className="min-w-0 truncate">{summary.text}</span>
        {summary.failed > 0 && <span className="shrink-0 text-2xs font-medium text-red-400">{summary.failed} failed</span>}
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition', expanded ? 'rotate-180' : 'opacity-60 group-hover:opacity-100')} />
      </button>
      {expanded ? (
        <div className="ml-2 border-l border-white/[0.08] pl-2">
          {steps.map((step) => (
            <ToolOutputBlock key={step.id} label={step.label} content={step.content} pending={step.pending} compact={compact} />
          ))}
        </div>
      ) : current ? (
        <div className="ml-2 border-l border-white/[0.08] pl-2">
          <ToolOutputBlock label={current.label} content={current.content} pending compact={compact} />
        </div>
      ) : null}
    </div>
  );
}
