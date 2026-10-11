import { describe, expect, it } from 'vitest';
import { retrievalMarkdown, summarizeRetrieval, type RetrievalMeasurement } from '../../../src/services/codeIndex/benchmark/benchmarkReport.js';

describe('benchmark reporting', () => {
  it('reports regressions and failed tasks without turning them into savings', () => {
    const rows: RetrievalMeasurement[] = [
      { task: 'lookup', iteration: 1, mode: 'off', success: true, tokens: 100, milliseconds: 2, toolCalls: 2 },
      { task: 'lookup', iteration: 1, mode: 'on', success: false, tokens: 150, milliseconds: 3, toolCalls: 2 },
    ];
    expect(summarizeRetrieval(rows).tokenReductionPercent).toBe(-50);
    expect(summarizeRetrieval(rows).on.successes).toBe(0);
    expect(retrievalMarkdown(rows)).toContain('| on | 0/1 | 150 |');
    expect(retrievalMarkdown(rows)).toContain('-50.00%');
  });
});
