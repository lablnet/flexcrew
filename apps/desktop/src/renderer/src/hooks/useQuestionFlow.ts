import type { PendingQA } from '../../../shared/types/qa.js';
import type { QuestionProgress } from '../contexts/InlinePromptsContext.js';
import { chooseOption, goToQuestion } from '../lib/questionFlow.js';

/**
 * Stepping through one set of agent questions (shared by the inline card and the dialog). The
 * progress lives in `usePendingPrompts`, keyed by question set, so moving between card and
 * dialog keeps the answers given so far.
 */
export function useQuestionFlow(qa: PendingQA, onSubmit: (answers: Record<string, string>) => void, progress: QuestionProgress) {
  const { state, setState } = progress;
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
    back: () => setState(goToQuestion(qa.questions, state, state.index - 1)),
    canNext: !!selected && !isLast,
    next: () => setState(goToQuestion(qa.questions, state, state.index + 1)),
    canFinish: !!selected && isLast,
    finish: () => { if (selected) choose(selected); },
  };
}
