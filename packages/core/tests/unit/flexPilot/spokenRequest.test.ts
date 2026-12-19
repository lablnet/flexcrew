import { describe, expect, it } from 'vitest';
import { ADDRESSED_UNKNOWN, NOT_ADDRESSED, spokenRequestProblem, type Decider } from '../../../src/services/flexPilot/index.js';

function decider(answer: (text: string) => number | undefined | Error | 'never'): Decider & { asked: string[] } {
  const asked: string[] = [];
  return {
    name: 'fake',
    asked,
    async decide(questions, input, signal) {
      asked.push(`${questions[0].name}: ${input.text}`);
      const p = answer(input.text ?? '');
      if (p === 'never') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
      if (p instanceof Error) throw p;
      return [{ name: questions[0].name, kind: 'predicate', latencyMs: 1, backend: 'fake', probability: p }];
    },
  };
}

describe('spokenRequestProblem', () => {
  it('lets a request meant for Flex Pilot start, and asks the right question about the words', async () => {
    const d = decider(() => 0.9);
    expect(await spokenRequestProblem(d, 'make a note called ideas')).toBeNull();
    expect(d.asked).toEqual(['addressed_to_agent: make a note called ideas']);
  });

  it('starts nothing for talk that was not meant for it', async () => {
    expect(await spokenRequestProblem(decider(() => 0.2), 'yeah I will call you back later')).toBe(NOT_ADDRESSED);
  });

  it('fails closed without an answer, on an error, and when the answer takes too long', async () => {
    expect(await spokenRequestProblem(decider(() => undefined), 'x')).toBe(ADDRESSED_UNKNOWN);
    expect(await spokenRequestProblem(decider(() => new Error('down')), 'x')).toBe(ADDRESSED_UNKNOWN);
    const stop = new AbortController();
    const pending = spokenRequestProblem(decider(() => 'never'), 'x', stop.signal);
    stop.abort();
    expect(await pending).toBe(ADDRESSED_UNKNOWN);
  });
});
