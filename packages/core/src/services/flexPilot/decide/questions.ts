/**
 * Bounded, typed judgments a decision model answers quickly: is this speech
 * for the agent, which element did the user mean, did the step work, how
 * risky is this action, is the plan stale. The wording lives here only, so
 * every decider sees the same instructions.
 */

import { RISK_INSTRUCTIONS } from '../safety/riskScorer.js';

export type QuestionKind = 'predicate' | 'choice' | 'score';

export interface DecisionQuestion {
  name: string;
  kind: QuestionKind;
  instructions: string;
  /** For `choice`: at least two distinct options. */
  options?: readonly string[];
  /** For `score`: answers run 0 .. levels-1 (2-10 levels, default 5). */
  levels?: number;
}

export interface DecisionAnswer {
  name: string;
  kind: QuestionKind;
  /** `predicate`: 0..1. */
  probability?: number;
  /** `choice`: one of the options, exactly. */
  choice?: string;
  /** `choice`: a probability per option, when the decider reports them. */
  probabilities?: Readonly<Record<string, number>>;
  /** `score`: 0 .. levels-1, may be fractional. */
  score?: number;
  /** How sure the decider says it is, when it says. */
  confidence?: number;
  latencyMs: number;
  backend: string;
}

export const DEFAULT_SCORE_LEVELS = 5;
export const MAX_SCORE_LEVELS = 10;

export const addressedToAgent = (): DecisionQuestion => ({
  name: 'addressed_to_agent',
  kind: 'predicate',
  instructions:
    'Is this transcript chunk a request or instruction addressed to the computer assistant (as opposed to ' +
    'background talk, a phone call, or the user talking to someone else)?',
});

export const targetChoice = (options: readonly string[]): DecisionQuestion => ({
  name: 'target',
  kind: 'choice',
  instructions:
    "The user referred to something on screen (for example 'this' or 'that'). Which candidate element do they most likely mean?",
  options,
});

export const stepDone = (): DecisionQuestion => ({
  name: 'step_done',
  kind: 'predicate',
  instructions: 'Looking at the latest screenshot, has the expected effect described in the text happened?',
});

export const riskScore = (levels = DEFAULT_SCORE_LEVELS): DecisionQuestion => ({
  name: 'risk',
  kind: 'score',
  instructions: RISK_INSTRUCTIONS,
  levels,
});

export const needsReplan = (): DecisionQuestion => ({
  name: 'needs_replan',
  kind: 'predicate',
  instructions:
    'Given the latest screenshot and the plan in the text, is the plan stale (the screen changed in a way that ' +
    'makes the remaining steps wrong, e.g. a dialog, error, login wall or a different app appeared)?',
});

/** The levels a score question uses. */
export function levelsOf(question: DecisionQuestion): number {
  return question.levels ?? DEFAULT_SCORE_LEVELS;
}

/** Throws on a question set no decider should be asked: duplicate names, bad options or levels. */
export function validateQuestions(questions: readonly DecisionQuestion[]): void {
  if (new Set(questions.map((q) => q.name)).size !== questions.length) throw new Error('duplicate question name');
  for (const q of questions) {
    if (!q.name || !['predicate', 'choice', 'score'].includes(q.kind)) throw new Error('invalid question');
    if (q.kind === 'choice' && (!q.options || q.options.length < 2 || new Set(q.options).size !== q.options.length)) {
      throw new Error('a choice needs at least two distinct options');
    }
    if (q.kind === 'score' && q.levels !== undefined && !(Number.isInteger(q.levels) && q.levels >= 2 && q.levels <= MAX_SCORE_LEVELS)) {
      throw new Error(`a score needs 2 to ${MAX_SCORE_LEVELS} levels`);
    }
  }
}
