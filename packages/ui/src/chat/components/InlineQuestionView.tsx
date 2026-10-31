import { HelpCircle } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { MarkdownContent } from './MarkdownContent.js';

export interface InlineQuestionViewProps {
  id: string;
  question: string;
  detail?: string;
  options: readonly string[];
  selected?: string;
  stepLabel?: string;
  canBack?: boolean;
  canNext?: boolean;
  canFinish?: boolean;
  compact?: boolean;
  onChoose: (option: string) => void;
  onCancel: () => void;
  onBack?: () => void;
  onNext?: () => void;
  onFinish?: () => void;
}

/** Host-agnostic inline clarifying-question card matching desktop's InlineQuestionCard design. */
export function InlineQuestionView({
  id,
  question,
  detail,
  options,
  selected,
  stepLabel,
  canBack,
  canNext,
  canFinish,
  compact = false,
  onChoose,
  onCancel,
  onBack,
  onNext,
  onFinish,
}: InlineQuestionViewProps) {
  return (
    <div
      tabIndex={-1}
      role="group"
      aria-labelledby={`question-${id}`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}
      data-testid="inline-question"
      className={`${compact ? 'my-2 p-2.5' : 'my-3 p-3.5'} rounded-xl border border-brand/30 bg-brand/[0.06] text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/50`}
    >
      <div className="flex items-start gap-2.5">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs text-subtle">
            {detail ? 'Review before continuing' : 'Question'}
            {stepLabel ? ` ${stepLabel}` : ''}
          </p>
          <p id={`question-${id}`} className="m-0 mt-0.5 text-sm font-medium text-white">{question}</p>
        </div>
      </div>
      {detail && (
        <div aria-label="Details" className="mt-2.5 max-h-[45vh] overflow-y-auto rounded-lg border border-white/[0.08] bg-surface-code px-4 py-2">
          <MarkdownContent content={detail} />
        </div>
      )}
      <div className="mt-2.5 flex flex-col gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={selected === option}
            onClick={() => onChoose(option)}
            className={`cursor-pointer rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
              selected === option
                ? 'border-brand/50 bg-brand/10 text-white'
                : 'border-white/10 bg-white/[0.03] text-subtle-light hover:border-white/20 hover:bg-white/[0.06]'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <span className="flex-1" />
        {onBack && <Button variant="outline" size="sm" disabled={!canBack} onClick={onBack}>Back</Button>}
        {canNext && onNext && <Button variant="primary" size="sm" onClick={onNext}>Next</Button>}
        {canFinish && onFinish && <Button variant="primary" size="sm" onClick={onFinish}>Done</Button>}
      </div>
    </div>
  );
}
