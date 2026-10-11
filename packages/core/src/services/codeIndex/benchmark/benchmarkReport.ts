export interface RetrievalMeasurement {
  task: string;
  iteration: number;
  mode: 'off' | 'on';
  success: boolean;
  tokens: number;
  milliseconds: number;
  toolCalls: number;
  error?: string;
}

/** Report raw paired observations; savings never substitute for retrieval correctness. */
export function summarizeRetrieval(rows: RetrievalMeasurement[]) {
  const summary = (mode: 'off' | 'on') => {
    const selected = rows.filter(row => row.mode === mode);
    const durations = selected.map(row => row.milliseconds).sort((a, b) => a - b);
    return { runs: selected.length, successes: selected.filter(row => row.success).length, tokens: selected.reduce((sum, row) => sum + row.tokens, 0), medianMs: durations.length ? durations[Math.floor(durations.length / 2)]! : 0 };
  };
  const off = summary('off'); const on = summary('on');
  return { off, on, tokenReductionPercent: off.tokens ? 100 * (off.tokens - on.tokens) / off.tokens : null };
}

export function retrievalMarkdown(rows: RetrievalMeasurement[]): string {
  const result = summarizeRetrieval(rows);
  return [
    '# Code indexing benchmark', '',
    'Deterministic retrieval measurements on a generated fixture corpus. Tokens use cl100k_base and include serialized tool responses. These results do not measure complete coding tasks, provider billing or model reasoning.', '',
    '| Mode | Successful retrievals | Returned tokens | Median query time (ms) |',
    '| --- | ---: | ---: | ---: |',
    ...(['off', 'on'] as const).map(mode => `| ${mode} | ${result[mode].successes}/${result[mode].runs} | ${result[mode].tokens} | ${result[mode].medianMs.toFixed(2)} |`), '',
    `Returned-token reduction: ${result.tokenReductionPercent?.toFixed(2) ?? 'n/a'}%. Negative means indexing returned more tokens.`, '',
    '| Task | Iteration | Mode | Success | Tokens | Time (ms) | Tool calls |',
    '| --- | ---: | --- | --- | ---: | ---: | ---: |',
    ...rows.map(row => `| ${row.task} | ${row.iteration} | ${row.mode} | ${row.success} | ${row.tokens} | ${row.milliseconds.toFixed(2)} | ${row.toolCalls} |`), '',
  ].join('\n');
}
