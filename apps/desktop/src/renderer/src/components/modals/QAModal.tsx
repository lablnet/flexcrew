import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog, MarkdownContent } from '@flexcrew/ui';
import type { PendingQA } from '../../../../shared/types/qa.js';

export type { PendingQA } from '../../../../shared/types/qa.js';

interface QAModalProps {
  qa: PendingQA;
  onSubmit: (answers: Record<string, string>) => void;
  onCancel: () => void;
}

export function QAModal({ qa, onSubmit, onCancel }: QAModalProps) {
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const current = qa.questions[qIdx];
  if (!current) return null;

  const selectOption = (option: string) => {
    const next = { ...answers, [current.id]: option };
    setAnswers(next);

    if (qIdx < qa.questions.length - 1) {
      setQIdx((i) => i + 1);
      return;
    }

    const final: Record<string, string> = { ...next };
    for (const q of qa.questions) {
      if (!final[q.id] && q.options[0]) {
        final[q.id] = q.options[0];
      }
    }
    onSubmit(final);
  };

  const allAnswered = qa.questions.every((q) => q.id in answers || q.id === current.id);

  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onCancel(); }}
      icon={HelpCircle}
      title={current.detail ? 'Review before continuing' : 'Quick questions'}
      description={qa.questions.length > 1 ? `Question ${qIdx + 1} of ${qa.questions.length}` : undefined}
      footerStart={<Button variant="outline" onClick={onCancel}>Cancel</Button>}
      footer={
        <>
          <Button variant="outline" disabled={qIdx === 0} onClick={() => setQIdx((i) => Math.max(0, i - 1))}>Back</Button>
          {answers[current.id] && qIdx < qa.questions.length - 1 && (
            <Button variant="primary" onClick={() => setQIdx((i) => i + 1)}>Next</Button>
          )}
          {allAnswered && qIdx === qa.questions.length - 1 && answers[current.id] && (
            <Button variant="primary" onClick={() => selectOption(answers[current.id])}>Done</Button>
          )}
        </>
      }
    >
      {current.detail && (
        // A plan (or other long text) to read before choosing; scrolls inside the dialog.
        <div aria-label="Details" className="mb-4 max-h-[45vh] overflow-y-auto rounded-lg border border-white/[0.08] bg-surface-code px-4 py-2">
          <MarkdownContent content={current.detail} />
        </div>
      )}
      <p className="mb-3 mt-0 text-sm font-medium text-white">{current.question}</p>
      <div className="flex flex-col gap-2">
        {current.options.map((opt) => {
          const selected = answers[current.id] === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => selectOption(opt)}
              className={`cursor-pointer rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                selected
                  ? 'border-brand/50 bg-brand/10 text-white'
                  : 'border-white/10 bg-white/[0.03] text-subtle-light hover:border-white/20 hover:bg-white/[0.06]'
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </AppDialog>
  );
}
