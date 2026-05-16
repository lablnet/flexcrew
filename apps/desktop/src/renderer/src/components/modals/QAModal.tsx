import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from '@lablnet/ui';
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
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20">
              <HelpCircle className="h-5 w-5 text-indigo-400" />
            </div>
            <div className="text-left">
              <DialogTitle>Quick questions</DialogTitle>
              <DialogDescription>
                Question {qIdx + 1} of {qa.questions.length}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <p className="text-sm font-medium text-white">{current.question}</p>

        <div className="flex flex-col gap-2">
          {current.options.map((opt) => {
            const selected = answers[current.id] === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => selectOption(opt)}
                className={`rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                  selected
                    ? 'border-indigo-500/50 bg-indigo-500/10 text-white'
                    : 'border-white/10 bg-white/[0.03] text-subtle-light hover:border-white/20 hover:bg-white/[0.06]'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={qIdx === 0}
              onClick={() => setQIdx((i) => Math.max(0, i - 1))}
            >
              Back
            </Button>
            {answers[current.id] && qIdx < qa.questions.length - 1 && (
              <Button variant="primary" onClick={() => setQIdx((i) => i + 1)}>
                Next
              </Button>
            )}
            {allAnswered && qIdx === qa.questions.length - 1 && answers[current.id] && (
              <Button variant="primary" onClick={() => selectOption(answers[current.id])}>
                Done
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}