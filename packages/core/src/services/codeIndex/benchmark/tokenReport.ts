import { percentile } from './metrics.js';

/** The kinds of work an agent does with a code search, each measured with the index off and on. */
export type TokenTaskKind = 'read-definition' | 'file-overview' | 'find-uses';

export const TOKEN_TASK_LABELS: Record<TokenTaskKind, string> = {
  'read-definition': 'Find a function and read all of it',
  'file-overview': 'See what a file contains',
  'find-uses': 'Find where a name is used',
};

/** One target in one mode. `complete` is whether the answer held what the task needs (checked against the sources, not the index). */
export interface TokenObservation {
  kind: TokenTaskKind;
  target: string;
  mode: 'off' | 'on';
  tokens: number;
  toolCalls: number;
  complete: boolean;
}

export interface TokenKindSummary {
  targets: number;
  off: { tokens: number; median: number; complete: number; toolCalls: number };
  on: { tokens: number; median: number; complete: number; toolCalls: number };
  /** Targets where the index returned fewer tokens than the baseline. */
  indexSmaller: number;
  /** Percent fewer tokens in total; negative means the index returned more. */
  reductionPercent: number | null;
  /** Percent fewer tokens counting only targets where both modes were complete, so a baseline that stopped early is not credited. */
  reductionBothCompletePercent: number | null;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const reduction = (off: number, on: number) => (off ? (100 * (off - on)) / off : null);

export function summarizeTokens(observations: readonly TokenObservation[]): Partial<Record<TokenTaskKind, TokenKindSummary>> {
  const result: Partial<Record<TokenTaskKind, TokenKindSummary>> = {};
  for (const kind of new Set(observations.map(o => o.kind))) {
    const of = (mode: 'off' | 'on') => new Map(observations.filter(o => o.kind === kind && o.mode === mode).map(o => [o.target, o]));
    const off = of('off'); const on = of('on');
    const targets = [...off.keys()].filter(target => on.has(target));
    const side = (map: Map<string, TokenObservation>) => {
      const rows = targets.map(target => map.get(target)!);
      return { tokens: sum(rows.map(r => r.tokens)), median: percentile(rows.map(r => r.tokens), 50), complete: rows.filter(r => r.complete).length, toolCalls: sum(rows.map(r => r.toolCalls)) };
    };
    const both = targets.filter(target => off.get(target)!.complete && on.get(target)!.complete);
    const offTotal = side(off); const onTotal = side(on);
    result[kind] = {
      targets: targets.length, off: offTotal, on: onTotal,
      indexSmaller: targets.filter(target => on.get(target)!.tokens < off.get(target)!.tokens).length,
      reductionPercent: reduction(offTotal.tokens, onTotal.tokens),
      reductionBothCompletePercent: reduction(sum(both.map(t => off.get(t)!.tokens)), sum(both.map(t => on.get(t)!.tokens))),
    };
  }
  return result;
}

/** What must hold whatever the model or machine: the index never makes the answer less complete, and never returns far more than reading. */
export function tokenFailures(summary: Partial<Record<TokenTaskKind, TokenKindSummary>>): string[] {
  const failures: string[] = [];
  for (const [kind, item] of Object.entries(summary) as Array<[TokenTaskKind, TokenKindSummary]>) {
    if (item.on.complete < item.off.complete) failures.push(`${TOKEN_TASK_LABELS[kind]}: the index was complete for ${item.on.complete} of ${item.targets} targets, the baseline for ${item.off.complete}`);
    if (item.on.complete / item.targets < 0.9) failures.push(`${TOKEN_TASK_LABELS[kind]}: the index was complete for only ${item.on.complete} of ${item.targets} targets`);
    if (item.on.tokens > item.off.tokens * 1.1) failures.push(`${TOKEN_TASK_LABELS[kind]}: the index returned more than 10% more tokens in total (${item.on.tokens} against ${item.off.tokens})`);
  }
  return failures;
}

const pct = (value: number | null) => (value === null ? 'n/a' : value.toFixed(0) + '%');

export function tokenMarkdown(summary: Partial<Record<TokenTaskKind, TokenKindSummary>>, repository: string): string {
  const rows = (Object.keys(TOKEN_TASK_LABELS) as TokenTaskKind[]).filter(kind => summary[kind]).map(kind => {
    const s = summary[kind]!;
    return `| ${TOKEN_TASK_LABELS[kind]} | ${s.targets} | ${s.off.tokens.toLocaleString('en-US')} | ${s.on.tokens.toLocaleString('en-US')} | **${pct(s.reductionPercent)}** | ${pct(s.reductionBothCompletePercent)} | ${s.indexSmaller}/${s.targets} | ${s.off.complete}/${s.targets} | ${s.on.complete}/${s.targets} |`;
  });
  return [
    `## Tokens an agent reads, with and without the index (${repository})`, '',
    'Each target is looked up the way an agent would, once without the index (regex symbol search, then a 60-line read, or the whole file, or a text search) and once with it. Tokens are cl100k_base over everything the tools returned. "Complete" is checked against the source: the whole function was returned, every top-level name of the file was listed, every file that uses the name was found.', '',
    '| Task | Targets | Tokens without | Tokens with | Fewer tokens | Fewer (both complete) | Index smaller | Complete without | Complete with |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...rows, '',
    'A negative reduction means the index returned more. A baseline that stops early looks cheap but misses part of the answer, which is why completeness is counted next to tokens.',
  ].join('\n');
}
