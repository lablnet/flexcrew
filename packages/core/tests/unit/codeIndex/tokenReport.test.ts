import { describe, expect, it } from 'vitest';
import { summarizeTokens, tokenFailures, tokenMarkdown, type TokenObservation } from '../../../src/services/codeIndex/benchmark/tokenReport.js';

const o = (target: string, mode: 'off' | 'on', tokens: number, complete = true, kind: TokenObservation['kind'] = 'read-definition'): TokenObservation => ({ kind, target, mode, tokens, toolCalls: 2, complete });

describe('token report', () => {
  it('totals tokens per task kind and counts where the index was smaller', () => {
    const s = summarizeTokens([o('a', 'off', 500), o('a', 'on', 200), o('b', 'off', 300), o('b', 'on', 400)])['read-definition']!;
    expect(s).toMatchObject({ targets: 2, indexSmaller: 1 });
    expect(s.off.tokens).toBe(800); expect(s.on.tokens).toBe(600);
    expect(s.reductionPercent).toBe(25);
  });
  it('does not credit a baseline that stopped before the end of the answer', () => {
    const s = summarizeTokens([o('a', 'off', 100, false), o('a', 'on', 300), o('b', 'off', 400), o('b', 'on', 200)])['read-definition']!;
    expect(s.reductionPercent).toBeCloseTo(100 * (500 - 500) / 500);
    // Only target b counts when both were complete: 400 against 200.
    expect(s.reductionBothCompletePercent).toBe(50);
    expect(s.off.complete).toBe(1); expect(s.on.complete).toBe(2);
  });
  it('ignores a target measured in only one mode', () => {
    expect(summarizeTokens([o('a', 'off', 100)])['read-definition']!.targets).toBe(0);
  });
  it('fails when the index is less complete or returns much more', () => {
    const lessComplete = summarizeTokens([o('a', 'off', 100), o('a', 'on', 50, false)]);
    expect(tokenFailures(lessComplete).join('\n')).toMatch(/complete for 0 of 1/);
    const heavier = summarizeTokens([o('a', 'off', 100), o('a', 'on', 300)]);
    expect(tokenFailures(heavier).join('\n')).toMatch(/more than 10%/);
    expect(tokenFailures(summarizeTokens([o('a', 'off', 100), o('a', 'on', 60)]))).toEqual([]);
  });
  it('renders one row per kind', () => {
    const text = tokenMarkdown(summarizeTokens([o('a', 'off', 100), o('a', 'on', 60), o('f', 'off', 900, true, 'file-overview'), o('f', 'on', 90, true, 'file-overview')]), 'x');
    expect(text).toContain('Find a function and read all of it');
    expect(text).toContain('See what a file contains');
    expect(text).toContain('**90%**');
  });
});
