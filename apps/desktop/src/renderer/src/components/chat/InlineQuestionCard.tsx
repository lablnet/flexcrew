import { FolderOpen, HelpCircle } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { MarkdownContent } from '@flexcrew/ui';
import type { PendingQA } from '../../../../shared/types/qa.js';
import type { QuestionProgress } from '../../contexts/InlinePromptsContext.js';
import { useQuestionFlow } from '../../hooks/useQuestionFlow.js';
import { useRevealOnMount } from '../../hooks/useRevealOnMount.js';
import { onEscape } from '../../lib/promptKeys.js';

interface InlineQuestionCardProps {
  qa: PendingQA;
  onSubmit: (answers: Record<string, string>) => void;
  onCancel: () => void;
  progress: QuestionProgress;
  compact?: boolean;
}

/** The agent's multiple-choice questions, one at a time, at the end of the conversation. */
export function InlineQuestionCard({ qa, onSubmit, onCancel, progress, compact = false }: InlineQuestionCardProps) {
  const ref = useRevealOnMount<HTMLDivElement>();
  const flow = useQuestionFlow(qa, onSubmit, progress);
  const current = flow.current;
  if (!current) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby={`question-${qa.id}`}
      onKeyDown={onEscape(onCancel)}
      data-testid="inline-question"
      className={`${compact ? 'my-2 p-2.5' : 'my-3 p-3.5'} rounded-xl border border-brand/30 bg-brand/[0.06] text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/50`}
    >
      <div className="flex items-start gap-2.5">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs text-subtle">
            {current.detail ? 'Review before continuing' : 'Question'}
            {flow.total > 1 && ` ${flow.index + 1} of ${flow.total}`}
          </p>
          <p id={`question-${qa.id}`} className="m-0 mt-0.5 text-sm font-medium text-white">{current.question}</p>
        </div>
      </div>
      {current.detail && (
        // A plan (or other long text) to read before choosing; scrolls inside the card.
        <div aria-label="Details" className="mt-2.5 max-h-[45vh] overflow-y-auto rounded-lg border border-white/[0.08] bg-surface-code px-4 py-2">
          <MarkdownContent content={current.detail} />
        </div>
      )}
      {flow.isText ? (
        <div className="mt-2.5 flex items-center gap-2">
          <input
            key={current.id}
            type="text"
            autoFocus
            value={flow.textValue}
            onChange={(event) => flow.setText(event.target.value)}
            onKeyDown={flow.onTextKeyDown}
            placeholder={current.placeholder ?? (current.optional ? 'Optional — press Enter to skip' : 'Type your answer…')}
            aria-labelledby={`question-${qa.id}`}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-subtle focus:border-brand/50 focus:outline-none"
          />
          {flow.isFile && (
            <Button variant="outline" size="sm" onClick={() => void flow.browseFile()} className="shrink-0 whitespace-nowrap">
              <FolderOpen className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Browse…
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-2.5 flex flex-col gap-1.5">
          {(current.options ?? []).map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={flow.selected === option}
              onClick={() => flow.choose(option)}
              className={`cursor-pointer rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                flow.selected === option
                  ? 'border-brand/50 bg-brand/10 text-white'
                  : 'border-white/10 bg-white/[0.03] text-subtle-light hover:border-white/20 hover:bg-white/[0.06]'
              }`}
            >
              {option}
            </button>
          ))}
          {flow.otherOpen ? (
            <div className="flex items-center gap-2 rounded-lg border border-brand/50 bg-brand/10 px-3 py-2">
              <input
                type="text"
                autoFocus
                value={flow.otherText}
                onChange={(e) => flow.setOtherText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && flow.canSubmitOther) {
                    e.preventDefault();
                    flow.submitOther();
                  } else if (e.key === 'Escape') {
                    e.stopPropagation();
                    flow.closeOther();
                  }
                }}
                placeholder="Type your own answer…"
                aria-label="Other answer"
                className="min-w-0 flex-1 border-0 bg-transparent text-sm text-white placeholder:text-subtle focus:outline-none"
              />
              <Button variant="primary" size="sm" disabled={!flow.canSubmitOther} onClick={flow.submitOther}>
                {flow.isLast ? 'Done' : 'Next'}
              </Button>
            </div>
          ) : (
            <button
              type="button"
              aria-pressed={flow.selectedIsCustom}
              onClick={flow.openOther}
              className={`cursor-pointer rounded-lg border border-dashed px-3.5 py-2.5 text-left text-sm transition-colors ${
                flow.selectedIsCustom
                  ? 'border-brand/50 bg-brand/10 text-white'
                  : 'border-white/15 bg-white/[0.02] text-subtle hover:border-white/25 hover:bg-white/[0.05] hover:text-subtle-light'
              }`}
            >
              Other (specify…)
            </button>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <span className="flex-1" />
        {flow.total > 1 && <Button variant="outline" size="sm" disabled={!flow.canBack} onClick={flow.back}>Back</Button>}
        {flow.canSkip && <Button variant="ghost" size="sm" onClick={flow.skip}>Skip</Button>}
        {flow.canNext && <Button variant="primary" size="sm" onClick={flow.next}>Next</Button>}
        {flow.canFinish && <Button variant="primary" size="sm" onClick={flow.finish}>Done</Button>}
      </div>
    </div>
  );
}
