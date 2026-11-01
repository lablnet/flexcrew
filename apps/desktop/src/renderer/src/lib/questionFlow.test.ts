import { describe, expect, it } from 'vitest';
import {
  START_QUESTION_FLOW,
  canSubmitText,
  chooseCustomAnswer,
  chooseOption,
  goToQuestion,
  isCustomAnswer,
  isFileQuestion,
  isTextQuestion,
  setTextAnswer,
  submitTextAnswer,
  type QuestionFlowState,
} from './questionFlow.js';

const questions = [
  { id: 'lang', question: 'Language?', options: ['TypeScript', 'Python'] },
  { id: 'tests', question: 'Tests?', options: ['Yes', 'No'] },
];

const serverQuestions = [
  { id: 'host', question: 'Host?', placeholder: '203.0.113.7' },
  { id: 'port', question: 'Port?', placeholder: '22', optional: true },
  { id: 'kind', question: 'Type?', options: ['ssh', 'wsl'] },
];

describe('question flow', () => {
  it('steps to the next question and finishes with every answer', () => {
    const first = chooseOption(questions, START_QUESTION_FLOW, 'Python');
    expect(first).toEqual({ done: false, state: { index: 1, answers: { lang: 'Python' } } });
    const state = (first as { state: QuestionFlowState }).state;
    expect(chooseOption(questions, state, 'No')).toEqual({ done: true, answers: { lang: 'Python', tests: 'No' } });
  });

  it('ignores an option the question does not offer', () => {
    expect(chooseOption(questions, START_QUESTION_FLOW, 'Rust')).toEqual({ done: false, state: START_QUESTION_FLOW });
  });

  it('keeps answers when going back, and stays in range', () => {
    const state = { index: 1, answers: { lang: 'Python' } };
    expect(goToQuestion(questions, state, 0)).toEqual({ index: 0, answers: { lang: 'Python' } });
    expect(goToQuestion(questions, state, 5)).toBe(state);
  });

  it('fills a skipped question with its first option, as the dialog always did', () => {
    const jumped = goToQuestion(questions, START_QUESTION_FLOW, 1);
    expect(chooseOption(questions, jumped, 'Yes')).toEqual({ done: true, answers: { tests: 'Yes', lang: 'TypeScript' } });
  });

  it('distinguishes free-text, file, and choice questions', () => {
    expect(isTextQuestion(serverQuestions[0])).toBe(true);
    expect(isTextQuestion({ id: 'x', question: 'X?', options: [] })).toBe(true);
    expect(isTextQuestion(serverQuestions[2])).toBe(false);
    expect(isFileQuestion({ id: 'key', question: 'Key?', inputType: 'file' })).toBe(true);
    expect(isFileQuestion(serverQuestions[0])).toBe(false);
    expect(isFileQuestion({ id: 'opt', question: 'Pick', options: ['A'], inputType: 'file' })).toBe(false);
    expect(canSubmitText(serverQuestions[0], '   ')).toBe(false);
    expect(canSubmitText(serverQuestions[1], '')).toBe(true);
  });

  it('steps through required text, optional skipped text, and choice questions', () => {
    // Required text rejects blank input.
    expect(submitTextAnswer(serverQuestions, START_QUESTION_FLOW)).toEqual({ done: false, state: START_QUESTION_FLOW });

    const drafted = setTextAnswer(serverQuestions, START_QUESTION_FLOW, '  203.0.113.7  ');
    const step1 = submitTextAnswer(serverQuestions, drafted);
    expect(step1).toEqual({ done: false, state: { index: 1, answers: { host: '203.0.113.7' } } });

    // Optional port can be skipped with empty string.
    const step2 = submitTextAnswer(serverQuestions, (step1 as { state: QuestionFlowState }).state, '');
    expect(step2).toEqual({ done: false, state: { index: 2, answers: { host: '203.0.113.7', port: '' } } });

    const step3 = chooseOption(serverQuestions, (step2 as { state: QuestionFlowState }).state, 'ssh');
    expect(step3).toEqual({ done: true, answers: { host: '203.0.113.7', port: '', kind: 'ssh' } });
  });

  it('finishes when the last question is an optional text question', () => {
    const onlyText = [
      { id: 'host', question: 'Host?' },
      { id: 'jump', question: 'Jump host?', optional: true },
    ];
    const step1 = submitTextAnswer(onlyText, setTextAnswer(onlyText, START_QUESTION_FLOW, 'example.com'));
    const step2 = submitTextAnswer(onlyText, (step1 as { state: QuestionFlowState }).state, '');
    expect(step2).toEqual({ done: true, answers: { host: 'example.com', jump: '' } });
  });

  it('records custom ("Other") answers, ignores blank text, and recognizes custom selections', () => {
    expect(chooseCustomAnswer(questions, START_QUESTION_FLOW, '   ')).toEqual({ done: false, state: START_QUESTION_FLOW });
    const first = chooseCustomAnswer(questions, START_QUESTION_FLOW, '  Go instead  ');
    expect(first).toEqual({ done: false, state: { index: 1, answers: { lang: 'Go instead' } } });
    expect(isCustomAnswer(questions[0], 'Go instead')).toBe(true);
    expect(isCustomAnswer(questions[0], 'TypeScript')).toBe(false);
    expect(isCustomAnswer(serverQuestions[0], '203.0.113.7')).toBe(false);
    const state = (first as { state: QuestionFlowState }).state;
    expect(chooseCustomAnswer(questions, state, 'Only integration tests')).toEqual({
      done: true,
      answers: { lang: 'Go instead', tests: 'Only integration tests' },
    });
  });
});
