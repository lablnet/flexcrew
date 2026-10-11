/** One run of an agent on one task, with the index off or on. */
export interface AgentRun {
  task: string;
  iteration: number;
  mode: 'off' | 'on';
  success: boolean;
  milliseconds: number;
  toolCalls: number;
  indexCalls: number;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedUsd: number | null;
  error?: string;
}

export interface ModeSummary { runs: number; successes: number; meanToolCalls: number; meanMs: number; meanInputTokens: number | null; totalUsd: number | null }

const mean = (values: number[]): number => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const meanOrNull = (values: Array<number | null>): number | null => { const known = values.filter((v): v is number => v !== null); return known.length === values.length && known.length ? mean(known) : null; };

export function summarizeAgentRuns(runs: readonly AgentRun[]): Record<string, Record<'off' | 'on', ModeSummary>> {
  const result: Record<string, Record<'off' | 'on', ModeSummary>> = {};
  for (const task of new Set(runs.map(run => run.task))) {
    const of = (mode: 'off' | 'on'): ModeSummary => {
      const selected = runs.filter(run => run.task === task && run.mode === mode);
      const usd = selected.map(run => run.estimatedUsd);
      return {
        runs: selected.length, successes: selected.filter(run => run.success).length,
        meanToolCalls: mean(selected.map(run => run.toolCalls)), meanMs: mean(selected.map(run => run.milliseconds)),
        meanInputTokens: meanOrNull(selected.map(run => run.inputTokens)),
        totalUsd: usd.length && usd.every(value => value !== null) ? usd.reduce<number>((a, b) => a + (b ?? 0), 0) : null,
      };
    };
    result[task] = { off: of('off'), on: of('on') };
  }
  return result;
}

export function agentMarkdown(runs: readonly AgentRun[], model: string): string {
  const summary = summarizeAgentRuns(runs);
  const tokens = (value: number | null) => (value === null ? 'n/a' : Math.round(value).toLocaleString('en-US'));
  const line = (task: string, mode: 'off' | 'on') => { const s = summary[task]![mode]; return `| ${task} | ${mode} | ${s.successes}/${s.runs} | ${s.meanToolCalls.toFixed(1)} | ${tokens(s.meanInputTokens)} | ${(s.meanMs / 1000).toFixed(0)} | ${s.totalUsd === null ? 'n/a' : '$' + s.totalUsd.toFixed(3)} |`; };
  return [
    `## Coding tasks across several files (${model})`, '',
    'The agent is asked for a change the way a user would ask, without being told which file. A hidden check then compiles and runs the project. Runs alternate between the index off and on, so neither always goes first.', '',
    '| Task | Index | Passed | Tool calls (mean) | Input tokens (mean) | Time (s, mean) | Cost |', '|---|---|---:|---:|---:|---:|---:|',
    ...Object.keys(summary).flatMap(task => [line(task, 'off'), line(task, 'on')]),
    '', 'Few runs per task say little about a difference between the modes; read the pass counts first and the rest as a trend. Provider caching is not controlled.',
  ].join('\n');
}
