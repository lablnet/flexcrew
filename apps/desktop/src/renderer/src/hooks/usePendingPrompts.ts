import { useCallback, useMemo, useState } from 'react';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import type { PendingQA } from '../../../shared/types/qa.js';
import type { InlinePromptsApi } from '../contexts/InlinePromptsContext.js';
import { NO_SURFACES, countSurface, promptPlacement, type PromptSurface } from '../lib/pendingPrompts.js';
import { useAppCovered } from './useAppCovered.js';

interface PendingPromptsInput {
  approval: PendingApproval | null;
  qa: PendingQA | null;
  approve: (choice: ApprovalChoice) => void;
  submitQA: (answers: Record<string, string>) => void;
  cancelQA: () => void;
  /** Something the DOM check cannot see hides the conversation (the Settings page). */
  covered: boolean;
  /** The full-screen call view is open. */
  inCall: boolean;
  /** The Side Chat tab in front, or null. */
  sideChatTab: string | null;
}

/**
 * Decides, for the open chat's approval and questions, whether they show inside a conversation
 * on screen or in a dialog. Conversations report themselves through `register`.
 */
export function usePendingPrompts({ approval, qa, approve, submitQA, cancelQA, covered, inCall, sideChatTab }: PendingPromptsInput) {
  const [mounted, setMounted] = useState(NO_SURFACES);
  const register = useCallback((surface: PromptSurface) => {
    setMounted(current => countSurface(current, surface, 1));
    return () => setMounted(current => countSurface(current, surface, -1));
  }, []);

  const domCovered = useAppCovered();
  const context = { mounted, covered: covered || domCovered, inCall, sideChatTab };
  const approvalPlacement = approval ? promptPlacement('approval', approval, context) : null;
  const qaPlacement = qa ? promptPlacement('question', qa, context) : null;
  const inlineApproval = approvalPlacement === 'inline' ? approval : null;
  const inlineQA = qaPlacement === 'inline' ? qa : null;

  const inline = useMemo<InlinePromptsApi>(
    () => ({ approval: inlineApproval, qa: inlineQA, approve, submitQA, cancelQA, register }),
    [inlineApproval, inlineQA, approve, submitQA, cancelQA, register],
  );

  return {
    inline,
    dialogApproval: approvalPlacement === 'dialog' ? approval : null,
    dialogQA: qaPlacement === 'dialog' ? qa : null,
  };
}
