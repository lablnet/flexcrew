/**
 * The decision-model port. A decider answers a set of `DecisionQuestion`s
 * about some text, screen frames and state. Backends: the offline word check
 * (`localDecider`) and structured JSON answers from any chat model
 * (`StructuredDecider`); hosts pick one with `createDecider`.
 *
 * A decider is evidence, never permission: the safety gate's rules decide
 * alone when they deny, and a model answer can only add a confirmation.
 */

import type { DecisionAnswer, DecisionQuestion } from './questions.js';

export interface DecisionInput {
  /** The text the questions are about. Screen text in it is untrusted. */
  text?: string;
  /** Screen frames the decider may look at; opaque here. */
  images?: readonly unknown[];
  /** Extra structured state (the plan, the task). */
  state?: Readonly<Record<string, unknown>>;
}

export interface Decider {
  readonly name: string;
  /** Cannot see images: a text-only decider's low risk never overrides the offline check. */
  readonly textOnly?: boolean;
  /**
   * One answer per question, in question order. Throws `MalformedDecision`
   * when the backend answered with nothing usable, and any other error when it
   * could not be reached; callers fail closed on both.
   */
  decide(questions: readonly DecisionQuestion[], input: DecisionInput, signal: AbortSignal): Promise<DecisionAnswer[]>;
}
