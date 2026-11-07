import { InlineApprovalView, InlineQuestionView } from '@flexcrew/ui';
import type { Interaction } from '../../lib/types.js';

/** The approvals and questions a running reply is waiting on, drawn at the end of the transcript. */
export function PendingInteractions({ items, onAnswer }: { items: readonly Interaction[]; onAnswer: (id: string, answer: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="mx-auto w-full max-w-4xl px-4" aria-live="polite">
      {items.map((item) => item.kind === 'approval' ? (
        <InlineApprovalView
          key={item.id}
          id={item.id}
          subtitle={item.title}
          details={item.details ?? ''}
          onDeny={() => onAnswer(item.id, 'deny')}
          onAllowOnce={() => onAnswer(item.id, 'allow')}
          {...(item.allowAlways ? { alwaysLabel: 'Always allow file writes', onAllowAlways: () => onAnswer(item.id, 'allow-always') } : {})}
        />
      ) : (
        <InlineQuestionView
          key={item.id}
          id={item.id}
          question={item.title}
          options={item.options ?? []}
          onChoose={(option) => onAnswer(item.id, option)}
          onCancel={() => onAnswer(item.id, 'No answer')}
        />
      ))}
    </div>
  );
}
