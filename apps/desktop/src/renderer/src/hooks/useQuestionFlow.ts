import { useState } from 'react';
import type { PendingQA } from '../../../shared/types/qa.js';
import { START_QUESTION_FLOW, chooseOption, goToQuestion } from '../lib/questionFlow.js';

/**
 * Stepping through one set of agent questions (shared by the inline card and the dialog).
 * Mount it once per question set (key the component by `qa.id`) so a new set starts fresh.
 */
export function useQuestionFlow(qa: PendingQA, onSubmit: (answers: Record<string, string>) => void) {
  const [state, setState] = useState(START_QUESTION_FLOW);
  const total = qa.questions.length;
  const current = qa.questions[state.index] ?? null;
  const selected = current ? state.answers[current.id] : undefined;
  const isLast = state.index === total - 1;

  const choose = (option: string) => {
    const result = chooseOption(qa.questions, state, option);
    if (result.done) onSubmit(result.answers);
    else setState(result.state);
  };

  return {
    current,
    index: state.index,
    total,
    selected,
    choose,
    canBack: state.index > 0,
    back: () => setState(previous => goToQuestion(qa.questions, previous, previous.index - 1)),
    canNext: !!selected && !isLast,
    next: () => setState(previous => goToQuestion(qa.questions, previous, previous.index + 1)),
    canFinish: !!selected && isLast,
    finish: () => { if (selected) choose(selected); },
  };
}
