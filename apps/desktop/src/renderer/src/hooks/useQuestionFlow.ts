import { useEffect, useState } from 'react';
import type { PendingQA } from '../../../shared/types/qa.js';
import type { QuestionProgress } from '../contexts/InlinePromptsContext.js';
import { chooseCustomAnswer, chooseOption, goToQuestion, isCustomAnswer } from '../lib/questionFlow.js';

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
  const selectedIsCustom = isCustomAnswer(current, selected);

  const [otherOpen, setOtherOpen] = useState(selectedIsCustom);
  const [otherText, setOtherText] = useState(selectedIsCustom && selected ? selected : '');

  // Keep the custom input in sync when stepping between questions.
  useEffect(() => {
    const custom = isCustomAnswer(current, selected);
    setOtherOpen(custom);
    setOtherText(custom && selected ? selected : '');
  }, [qa.id, state.index]);

  const applyResult = (result: ReturnType<typeof chooseOption>) => {
    if (result.done) onSubmit(result.answers);
    else setState(result.state);
  };

  const choose = (option: string) => {
    setOtherOpen(false);
    applyResult(chooseOption(qa.questions, state, option));
  };

  const submitOther = () => {
    applyResult(chooseCustomAnswer(qa.questions, state, otherText));
  };

  return {
    current,
    index: state.index,
    total,
    isLast,
    selected,
    selectedIsCustom,
    choose,
    otherOpen,
    otherText,
    openOther: () => setOtherOpen(true),
    closeOther: () => setOtherOpen(false),
    setOtherText,
    canSubmitOther: otherText.trim().length > 0,
    submitOther,
    canBack: state.index > 0,
    back: () => setState(goToQuestion(qa.questions, state, state.index - 1)),
    canNext: !!selected && !isLast,
    next: () => setState(goToQuestion(qa.questions, state, state.index + 1)),
    canFinish: !!selected && isLast,
    finish: () => {
      if (!selected) return;
      if (selectedIsCustom) applyResult(chooseCustomAnswer(qa.questions, state, selected));
      else choose(selected);
    },
  };
}
