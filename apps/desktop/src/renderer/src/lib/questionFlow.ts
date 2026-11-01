import type { Question } from '@flexcrew/core/types/qa.js';

/**
 * Stepping through the agent's interactive questions (multiple-choice or free-text), one at a time.
 * Pure rules for the inline question card and dialog (`useQuestionFlow` is the React binding).
 */
export interface QuestionFlowState {
  index: number;
  answers: Readonly<Record<string, string>>;
}

export const START_QUESTION_FLOW: QuestionFlowState = { index: 0, answers: {} };

export type QuestionFlowResult =
  | { done: false; state: QuestionFlowState }
  | { done: true; answers: Record<string, string> };

/** Whether a question takes free-text input instead of fixed choices. */
export function isTextQuestion(question: Question): boolean {
  return !question.options || question.options.length === 0;
}

/** Whether a free-text question should offer a native file-picker Browse button. */
export function isFileQuestion(question: Question): boolean {
  return isTextQuestion(question) && question.inputType === 'file';
}

/** Whether the current free-text draft is allowed to advance or finish. */
export function canSubmitText(question: Question, value: string): boolean {
  return Boolean(question.optional || value.trim().length > 0);
}

/** Fills any unanswered questions on completion (first option for choices, empty string for text). */
function finalizeAnswers(questions: readonly Question[], answers: Readonly<Record<string, string>>): Record<string, string> {
  const final: Record<string, string> = { ...answers };
  for (const question of questions) {
    if (question.id in final) continue;
    final[question.id] = question.options?.[0] ?? '';
  }
  return final;
}

function recordAnswer(questions: readonly Question[], state: QuestionFlowState, answer: string): QuestionFlowResult {
  const current = questions[state.index];
  if (!current) return { done: false, state };
  const answers = { ...state.answers, [current.id]: answer };
  if (state.index < questions.length - 1) return { done: false, state: { index: state.index + 1, answers } };
  return { done: true, answers: finalizeAnswers(questions, answers) };
}

/** Updates the in-progress draft for a free-text question without advancing. */
export function setTextAnswer(questions: readonly Question[], state: QuestionFlowState, value: string): QuestionFlowState {
  const current = questions[state.index];
  if (!current || !isTextQuestion(current)) return state;
  return { ...state, answers: { ...state.answers, [current.id]: value } };
}

/**
 * Commits the current free-text answer (trimmed) and advances, or finishes on the last question.
 * Required text questions ignore empty input; optional ones accept an empty string.
 */
export function submitTextAnswer(questions: readonly Question[], state: QuestionFlowState, override?: string): QuestionFlowResult {
  const current = questions[state.index];
  if (!current || !isTextQuestion(current)) return { done: false, state };
  const raw = override !== undefined ? override : (state.answers[current.id] ?? '');
  if (!canSubmitText(current, raw)) return { done: false, state };
  return recordAnswer(questions, state, raw.trim());
}

/**
 * Records `option` for the current multiple-choice question. The last answer finishes the flow; any
 * question still unanswered then (none, when stepping normally) gets its first option, as before.
 */
export function chooseOption(questions: readonly Question[], state: QuestionFlowState, option: string): QuestionFlowResult {
  const current = questions[state.index];
  if (!current || !current.options?.includes(option)) return { done: false, state };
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
  return Boolean(question && !isTextQuestion(question) && selected && !question.options?.includes(selected));
}

/** Moves to another question without changing any answer. */
export function goToQuestion(questions: readonly Question[], state: QuestionFlowState, index: number): QuestionFlowState {
  if (index < 0 || index >= questions.length || index === state.index) return state;
  return { ...state, index };
}
