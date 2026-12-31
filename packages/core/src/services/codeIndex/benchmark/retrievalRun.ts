import { performance } from 'node:perf_hooks';
import { rankOf, rankStats, summarizeLatency, type LatencySummary, type RankStats } from './metrics.js';
import { absentNames, askedVariants, QUERY_VARIANTS, type QueryVariant } from './queryVariants.js';

const RESULT_LIMIT = 10;

/** A declaration someone could be looking for. The answer is where it is, and it comes from outside the index. */
export interface RetrievalTarget { name: string; path: string }

/** Anything that answers a query with file paths, best first. */
export type PathSearcher = (query: string) => Promise<string[]>;

export interface RetrievalRow { stats: RankStats; latency: LatencySummary }

export interface SearcherReport {
  variants: Partial<Record<QueryVariant, RetrievalRow>>;
  /** Every query asked for a name that exists, in every way. */
  latency: LatencySummary;
  /** Queries for names that exist nowhere. */
  absentLatency: LatencySummary;
  /** Share of absent names that returned anything. */
  falsePositives: number;
  /** Of the files that declare an ambiguous name, how many were among the first ten. */
  ambiguousRecall: number;
}

/** Ask for each target in each way and score where its file shows up. */
export async function measureSearcher(
  targets: readonly RetrievalTarget[],
  ambiguous: ReadonlyArray<{ name: string; paths: readonly string[] }>,
  search: PathSearcher,
  absentCount = 30,
): Promise<SearcherReport> {
  const ranks = new Map<QueryVariant, number[]>();
  const times = new Map<QueryVariant, number[]>();
  const allTimes: number[] = [];
  for (const target of targets) {
    for (const [variant, query] of Object.entries(askedVariants(target.name)) as Array<[QueryVariant, string]>) {
      const started = performance.now();
      const paths = await search(query);
      const elapsed = performance.now() - started;
      allTimes.push(elapsed);
      (times.get(variant) ?? times.set(variant, []).get(variant)!).push(elapsed);
      // MRR must use the same result budget even if a searcher returns more candidates.
      (ranks.get(variant) ?? ranks.set(variant, []).get(variant)!).push(rankOf(paths.slice(0, RESULT_LIMIT), path => path === target.path));
    }
  }
  const variants: SearcherReport['variants'] = {};
  for (const variant of QUERY_VARIANTS) {
    const found = ranks.get(variant);
    if (found) variants[variant] = { stats: rankStats(found), latency: summarizeLatency(times.get(variant)!) };
  }
  let falsePositives = 0;
  const absent = absentNames(absentCount);
  const absentTimes: number[] = [];
  for (const name of absent) {
    const started = performance.now();
    if ((await search(name)).length) falsePositives++;
    absentTimes.push(performance.now() - started);
  }
  let recallSum = 0;
  for (const item of ambiguous) {
    const top = new Set((await search(item.name)).slice(0, RESULT_LIMIT));
    recallSum += item.paths.filter(path => top.has(path)).length / item.paths.length;
  }
  return { variants, latency: summarizeLatency(allTimes), absentLatency: summarizeLatency(absentTimes), falsePositives: absent.length ? falsePositives / absent.length : 0, ambiguousRecall: ambiguous.length ? recallSum / ambiguous.length : 1 };
}
