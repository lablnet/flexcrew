import { useEffect, useState, type KeyboardEvent } from 'react';
import type { PendingQA } from '../../../shared/types/qa.js';
import type { QuestionProgress } from '../contexts/InlinePromptsContext.js';
import {
  canSubmitText,
  chooseCustomAnswer,
  chooseOption,
  goToQuestion,
  isCustomAnswer,
  isFileQuestion,
  isTextQuestion,
  setTextAnswer,
  submitTextAnswer,
} from '../lib/questionFlow.js';

/**
 * Stepping through one set of agent questions (shared by the inline card and the dialog). The
 * progress lives in `usePendingPrompts`, keyed by question set, so moving between card and
 * dialog keeps the answers given so far.
 */
export function useQuestionFlow(qa: PendingQA, onSubmit: (answers: Record<string, string>) => void, progress: QuestionProgress) {
  const { state, setState } = progress;
  const total = qa.questions.length;
  const current = qa.questions[state.index] ?? null;
  const isText = current ? isTextQuestion(current) : false;
  const isFile = current ? isFileQuestion(current) : false;
  const selected = current ? state.answers[current.id] : undefined;
  const textValue = isText && current ? (state.answers[current.id] ?? '') : '';
  const isLast = state.index === total - 1;
  const textReady = isText && current ? canSubmitText(current, textValue) : false;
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

  const setText = (value: string) => {
    setState(setTextAnswer(qa.questions, state, value));
  };

  const submitText = (override?: string) => {
    applyResult(submitTextAnswer(qa.questions, state, override));
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (textReady) submitText();
  };

  const browseFile = async () => {
    if (!current || !isFile) return;
    const picked = await window.agentApi.pickQAFile(current.question);
    if (picked) setState(setTextAnswer(qa.questions, state, picked));
  };

  return {
    current,
    index: state.index,
    total,
    isLast,
    isText,
    isFile,
    selected,
    selectedIsCustom,
    textValue,
    choose,
    otherOpen,
    otherText,
    openOther: () => setOtherOpen(true),
    closeOther: () => setOtherOpen(false),
    setOtherText,
    canSubmitOther: otherText.trim().length > 0,
    submitOther,
    setText,
    browseFile,
    onTextKeyDown,
    canBack: state.index > 0,
    back: () => setState(goToQuestion(qa.questions, state, state.index - 1)),
    canSkip: isText && Boolean(current?.optional),
    skip: () => submitText(''),
    canNext: !isLast && (isText ? textReady : !!selected),
    next: () => {
      if (isText) submitText();
      else setState(goToQuestion(qa.questions, state, state.index + 1));
    },
    canFinish: isLast && (isText ? textReady : !!selected),
    finish: () => {
      if (isText) submitText();
      else if (!selected) return;
      else if (selectedIsCustom) applyResult(chooseCustomAnswer(qa.questions, state, selected));
      else choose(selected);
    },
  };
}
