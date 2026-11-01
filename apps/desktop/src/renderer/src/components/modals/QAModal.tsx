import { FolderOpen, HelpCircle } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog, MarkdownContent } from '@flexcrew/ui';
import type { PendingQA } from '../../../../shared/types/qa.js';
import type { QuestionProgress } from '../../contexts/InlinePromptsContext.js';
import { useQuestionFlow } from '../../hooks/useQuestionFlow.js';

export type { PendingQA } from '../../../../shared/types/qa.js';

interface QAModalProps {
  qa: PendingQA;
  onSubmit: (answers: Record<string, string>) => void;
  onCancel: () => void;
  progress: QuestionProgress;
}

/**
 * The agent's questions as a dialog, used only when the conversation that asked is not on screen
 * (`lib/pendingPrompts.ts`); otherwise `InlineQuestionCard` shows them in the chat. Both read
 * the same progress, so moving between them keeps the answers given so far.
 */
export function QAModal({ qa, onSubmit, onCancel, progress }: QAModalProps) {
  const flow = useQuestionFlow(qa, onSubmit, progress);
  const current = flow.current;
  if (!current) return null;

  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onCancel(); }}
      icon={HelpCircle}
      title={current.detail ? 'Review before continuing' : 'Quick questions'}
      description={flow.total > 1 ? `Question ${flow.index + 1} of ${flow.total}` : undefined}
      footerStart={<Button variant="outline" onClick={onCancel}>Cancel</Button>}
      footer={
        <>
          <Button variant="outline" disabled={!flow.canBack} onClick={flow.back}>Back</Button>
          {flow.canSkip && <Button variant="ghost" onClick={flow.skip}>Skip</Button>}
          {flow.canNext && <Button variant="primary" onClick={flow.next}>Next</Button>}
          {flow.canFinish && <Button variant="primary" onClick={flow.finish}>Done</Button>}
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
      {flow.isText ? (
        <div className="flex items-center gap-2">
          <input
            key={current.id}
            type="text"
            autoFocus
            value={flow.textValue}
            onChange={(event) => flow.setText(event.target.value)}
            onKeyDown={flow.onTextKeyDown}
            placeholder={current.placeholder ?? (current.optional ? 'Optional — press Enter to skip' : 'Type your answer…')}
            aria-label={current.question}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-subtle focus:border-brand/50 focus:outline-none"
          />
          {flow.isFile && (
            <Button variant="outline" onClick={() => void flow.browseFile()} className="shrink-0 whitespace-nowrap">
              <FolderOpen className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Browse…
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {(current.options ?? []).map((opt) => {
            const selected = flow.selected === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={selected}
                onClick={() => flow.choose(opt)}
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
          {flow.otherOpen ? (
            <div className="flex items-center gap-2 rounded-lg border border-brand/50 bg-brand/10 px-3.5 py-2.5">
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
              className={`cursor-pointer rounded-lg border border-dashed px-4 py-3 text-left text-sm transition-colors ${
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
    </AppDialog>
  );
}
