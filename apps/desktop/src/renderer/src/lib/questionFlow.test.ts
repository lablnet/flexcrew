import { describe, expect, it } from 'vitest';
import { START_QUESTION_FLOW, chooseCustomAnswer, chooseOption, goToQuestion, isCustomAnswer, type QuestionFlowState } from './questionFlow.js';

const questions = [
  { id: 'lang', question: 'Language?', options: ['TypeScript', 'Python'] },
  { id: 'tests', question: 'Tests?', options: ['Yes', 'No'] },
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

  it('records custom ("Other") answers, ignores blank text, and recognizes custom selections', () => {
    expect(chooseCustomAnswer(questions, START_QUESTION_FLOW, '   ')).toEqual({ done: false, state: START_QUESTION_FLOW });
    const first = chooseCustomAnswer(questions, START_QUESTION_FLOW, '  Go instead  ');
    expect(first).toEqual({ done: false, state: { index: 1, answers: { lang: 'Go instead' } } });
    expect(isCustomAnswer(questions[0], 'Go instead')).toBe(true);
    expect(isCustomAnswer(questions[0], 'TypeScript')).toBe(false);
    const state = (first as { state: QuestionFlowState }).state;
    expect(chooseCustomAnswer(questions, state, 'Only integration tests')).toEqual({
      done: true,
      answers: { lang: 'Go instead', tests: 'Only integration tests' },
    });
  });
});
