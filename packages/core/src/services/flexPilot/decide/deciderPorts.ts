/**
 * A decider in the places that ask it: the safety gate's risk score
 * (`RiskScorer`) and the task runner's done check (`StepDonePort`). The gate
 * and the runner stay unaware of deciders; these adapters are the only glue.
 */

import { plainLine } from '../../../utils/text/plainLine.js';
import type { StepDonePort } from '../planner/taskRunner.js';
import type { RiskScorer } from '../safety/riskScorer.js';
import { answerFor } from './answers.js';
import type { Decider } from './decider.js';
import { riskScore, stepDone } from './questions.js';

/**
 * The decider as the gate's risk scorer. Returns the raw score (the gate
 * validates it and falls back to the offline check), or undefined when the
 * decider gave no risk answer.
 */
export function deciderRiskScorer(decider: Decider): RiskScorer {
  return {
    name: decider.name,
    textOnly: decider.textOnly,
    async scoreRisk(request, signal) {
      const question = { ...riskScore(request.levels), instructions: request.instructions };
      const answers = await decider.decide([question], { text: request.text, images: request.images }, signal);
      return answerFor(answers, 'risk')?.score;
    },
  };
}

/**
 * The decider as the done check. A text-only decider cannot see whether the
 * screen changed, so it gives no verdict (null) rather than a guess; so does
 * an answer without a probability.
 */
export function deciderStepDone(decider: Decider): StepDonePort {
  return {
    async stepDone(task, summary, frame, signal) {
      if (decider.textOnly) return null;
      const text = `Task: ${plainLine(task)}\nExpected effect: ${plainLine(summary) || 'the task is complete'}`;
      const answers = await decider.decide([stepDone()], { text, images: frame === undefined ? [] : [frame] }, signal);
      const p = answerFor(answers, 'step_done')?.probability;
      return typeof p === 'number' ? p : null;
    },
  };
}
