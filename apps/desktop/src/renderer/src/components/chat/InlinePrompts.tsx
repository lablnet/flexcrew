import type { PromptSurface } from '../../lib/pendingPrompts.js';
import { useInlinePrompts } from '../../hooks/useInlinePrompts.js';
import { InlineApprovalCard } from './InlineApprovalCard.js';
import { InlineQuestionCard } from './InlineQuestionCard.js';

/** The approval and questions waiting in this conversation, drawn under its last message. */
export function InlinePrompts({ surface, compact = false }: { surface: PromptSurface; compact?: boolean }) {
  const prompts = useInlinePrompts(surface);
  return (
    <>
      {prompts.approval && prompts.approve && (
        <InlineApprovalCard key={prompts.approval.id} approval={prompts.approval} onApprove={prompts.approve} compact={compact} />
      )}
      {prompts.qa && prompts.submitQA && prompts.cancelQA && prompts.progress && (
        <InlineQuestionCard key={prompts.qa.id} qa={prompts.qa} onSubmit={prompts.submitQA} onCancel={prompts.cancelQA} progress={prompts.progress} compact={compact} />
      )}
    </>
  );
}
