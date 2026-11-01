import type { Question } from '@flexcrew/core/types/qa.js';

/**
 * Stepping through the agent's multiple-choice questions, one at a time. Pure rules for the
 * inline question card (`useQuestionFlow` is the React binding).
 */
export interface QuestionFlowState {
  index: number;
  answers: Readonly<Record<string, string>>;
}

export const START_QUESTION_FLOW: QuestionFlowState = { index: 0, answers: {} };

export type QuestionFlowResult =
  | { done: false; state: QuestionFlowState }
  | { done: true; answers: Record<string, string> };

function recordAnswer(questions: readonly Question[], state: QuestionFlowState, answer: string): QuestionFlowResult {
  const current = questions[state.index];
  if (!current) return { done: false, state };
  const answers = { ...state.answers, [current.id]: answer };
  if (state.index < questions.length - 1) return { done: false, state: { index: state.index + 1, answers } };
  const final: Record<string, string> = { ...answers };
  for (const question of questions) {
    if (!final[question.id] && question.options[0]) final[question.id] = question.options[0];
  }
  return { done: true, answers: final };
}

/**
 * Records `option` for the current question. The last answer finishes the flow; any question
 * still unanswered then (none, when stepping normally) gets its first option, as before.
 */
export function chooseOption(questions: readonly Question[], state: QuestionFlowState, option: string): QuestionFlowResult {
  const current = questions[state.index];
  if (!current || !current.options.includes(option)) return { done: false, state };
  return recordAnswer(questions, state, option);
}

/** Records a user-typed custom ("Other") answer for the current question. Blank text is ignored. */
export function chooseCustomAnswer(questions: readonly Question[], state: QuestionFlowState, text: string): QuestionFlowResult {
  const trimmed = text.trim();
  if (!trimmed) return { done: false, state };
  return recordAnswer(questions, state, trimmed);
}

/** Whether `selected` is a custom answer rather than one of `question`'s preset options. */
export function isCustomAnswer(question: Question | null, selected: string | undefined): boolean {
  return Boolean(question && selected && !question.options.includes(selected));
}

/** Moves to another question without changing any answer. */
export function goToQuestion(questions: readonly Question[], state: QuestionFlowState, index: number): QuestionFlowState {
  if (index < 0 || index >= questions.length || index === state.index) return state;
  return { ...state, index };
}
