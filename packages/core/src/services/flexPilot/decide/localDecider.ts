/**
 * The offline decider: word checks only, no network, instant, deliberately
 * conservative. It is the default when no decision model is set up and the
 * fallback inside the safety gate when a model is slow or failing.
 */

import { imperative, riskLevel } from '../safety/riskWords.js';
import type { Decider } from './decider.js';
import { levelsOf, type DecisionAnswer } from './questions.js';

/** Predicate answers the word check gives. */
export const LOCAL_PROBABILITIES = {
  addressed: 0.85,
  notAddressed: 0.3,
  replan: 0.1,
  unknown: 0.5,
} as const;

const WORDS = /[\p{L}\p{N}_]+/gu;

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(WORDS) ?? []);
}

export const localDecider: Decider = {
  name: 'local',
  textOnly: true,
  async decide(questions, input) {
    const started = performance.now();
    const text = input.text ?? '';
    return questions.map((q): DecisionAnswer => {
      const answer: DecisionAnswer = { name: q.name, kind: q.kind, latencyMs: 0, backend: 'local' };
      if (q.kind === 'predicate') {
        answer.probability =
          q.name === 'addressed_to_agent'
            ? imperative(text) ? LOCAL_PROBABILITIES.addressed : LOCAL_PROBABILITIES.notAddressed
            : q.name === 'needs_replan'
              ? LOCAL_PROBABILITIES.replan
              : LOCAL_PROBABILITIES.unknown;
      } else if (q.kind === 'choice') {
        // The option sharing the most words with the text; a small floor so every option has some weight.
        const said = words(text);
        const options = q.options ?? [];
        const scores = options.map((o) => [...words(o)].filter((w) => said.has(w)).length + 0.01);
        const total = scores.reduce((a, b) => a + b, 0) || 1;
        answer.probabilities = Object.fromEntries(options.map((o, i) => [o, scores[i] / total]));
        let best = 0;
        scores.forEach((s, i) => (s > scores[best] ? (best = i) : undefined));
        if (options.length) answer.choice = options[best];
      } else {
        answer.score = riskLevel(text, levelsOf(q));
      }
      answer.latencyMs = performance.now() - started;
      return answer;
    });
  },
};
