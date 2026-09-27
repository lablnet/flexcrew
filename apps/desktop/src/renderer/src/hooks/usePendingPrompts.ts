import { useCallback, useMemo, useState } from 'react';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import type { PendingQA } from '../../../shared/types/qa.js';
import type { InlinePromptsApi, QuestionProgress } from '../contexts/InlinePromptsContext.js';
import { NO_SURFACES, countSurface, promptPlacement, type PromptSurface } from '../lib/pendingPrompts.js';
import { START_QUESTION_FLOW, type QuestionFlowState } from '../lib/questionFlow.js';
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
 * on screen or in a dialog. Conversations report themselves through `register`. How far the user
 * got through a set of questions is kept here, so it survives a move between card and dialog.
 */
export function usePendingPrompts({ approval, qa, approve, submitQA, cancelQA, covered, inCall, sideChatTab }: PendingPromptsInput) {
  const [mounted, setMounted] = useState(NO_SURFACES);
  const register = useCallback((surface: PromptSurface) => {
    setMounted(current => countSurface(current, surface, 1));
    return () => setMounted(current => countSurface(current, surface, -1));
  }, []);

  // Progress belongs to one question set; a new set starts at its first question.
  const [flow, setFlow] = useState<{ id: string; state: QuestionFlowState } | null>(null);
  const qaId = qa?.id ?? null;
  const setQuestionState = useCallback((state: QuestionFlowState) => {
    if (qaId) setFlow({ id: qaId, state });
  }, [qaId]);
  const questionState = qaId && flow?.id === qaId ? flow.state : START_QUESTION_FLOW;
  const progress = useMemo<QuestionProgress>(() => ({ state: questionState, setState: setQuestionState }), [questionState, setQuestionState]);

  const domCovered = useAppCovered();
  const context = { mounted, covered: covered || domCovered, inCall, sideChatTab };
  const approvalPlacement = approval ? promptPlacement('approval', approval, context) : null;
  const qaPlacement = qa ? promptPlacement('question', qa, context) : null;
  const inlineApproval = approvalPlacement === 'inline' ? approval : null;
  const inlineQA = qaPlacement === 'inline' ? qa : null;

  const inline = useMemo<InlinePromptsApi>(
    () => ({ approval: inlineApproval, qa: inlineQA, progress, approve, submitQA, cancelQA, register }),
    [inlineApproval, inlineQA, progress, approve, submitQA, cancelQA, register],
  );

  return {
    inline,
    progress,
    dialogApproval: approvalPlacement === 'dialog' ? approval : null,
    dialogQA: qaPlacement === 'dialog' ? qa : null,
  };
}
