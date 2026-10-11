import { mkdirSync, mkdtempSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Workspace } from '../../../workspace/Workspace.js';
import { CodeIndexService } from '../indexing/CodeIndexService.js';
import { ParserWorker } from '../parsing/parserWorker.js';
import type { CodeIndexStore, ParsedCode } from '../types.js';
import { rankOf, rankStats, setScore, summarizeLatency } from './metrics.js';
import { generateProject, importersOf, mutate, seeded, type GeneratedFile } from './projectGenerator.js';
import { absentNames, askedVariants, QUERY_VARIANTS, type QueryVariant } from './queryVariants.js';
import type { PhaseCounters, ScaleResult } from './scaleReport.js';

export interface ScaleOptions {
  files: number;
  seed?: number;
  /** Opens the store; called again to reopen it for the warm start. The store must keep its contents between calls. */
  openStore: () => CodeIndexStore;
  /** Bytes the store holds on disk, when it has a file. */
  diskBytes?: () => number;
  /** Replaces the real parser worker (tests use a lighter one). */
  parse?: (path: string, source: string) => Promise<ParsedCode>;
  /** How many symbols are asked for, in each way. */
  queries?: number;
  log?: (message: string) => void;
}

/** Every file's mtime is set this far back so the stat check may trust it (the racy window is 2 s). */
const AGE_SECONDS = 3600;

function age(root: string, path: string, extraSeconds = 0): void {
  const when = Date.now() / 1000 - AGE_SECONDS - extraSeconds;
  utimesSync(join(root, path), when, when);
}

/** Samples what a long phase does to the process: peak memory and the longest the event loop was blocked. */
function sampler() {
  let peak = 0;
  let maxLag = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    maxLag = Math.max(maxLag, now - last - 10);
    last = now;
    peak = Math.max(peak, process.memoryUsage().rss);
  }, 10);
  return { stop: () => { clearInterval(timer); peak = Math.max(peak, process.memoryUsage().rss); return { peakRssMb: peak / 1048576, maxLoopLagMs: Math.max(0, maxLag) }; } };
}

/**
 * Builds a generated project on disk and measures one index over it, phase by phase. The
 * deterministic counters (files parsed, files read) are what a gate may rely on; times and memory
 * are reported. Ground truth comes from how the project was generated, never from the index.
 */
export async function runScale(options: ScaleOptions): Promise<ScaleResult> {
  const log = options.log ?? (() => undefined);
  const seed = options.seed ?? 1;
  const sampleSize = options.queries ?? 200;
  const added = Math.max(1, Math.floor(options.files * 0.01));
  // Generated together so the files added later are the project's next files.
  const project = generateProject(options.files + added, { seed });
  const initial = project.slice(0, options.files);
  const root = mkdtempSync(join(tmpdir(), 'flexcrew-scale-'));
  const counts = { parses: 0, reads: 0 };
  const worker = options.parse ? undefined : new ParserWorker();
  const parseFile = options.parse ?? ((path: string, source: string) => worker!.parse(path, source));
  const open = () => {
    const workspace = new Workspace(root);
    const readFile = workspace.readFile.bind(workspace);
    workspace.readFile = (...args: Parameters<Workspace['readFile']>) => { counts.reads++; return readFile(...args); };
    return new CodeIndexService({ workspace, openStore: options.openStore, enabled: () => true, parse: async (path, source) => { counts.parses++; return parseFile(path, source); } });
  };
  const write = (file: GeneratedFile, source: string, extraAge = 0) => {
    mkdirSync(dirname(join(root, file.path)), { recursive: true });
    writeFileSync(join(root, file.path), source);
    age(root, file.path, extraAge);
  };
  /** Run one phase and report what it cost. */
  const phase = async (work: () => Promise<void>): Promise<PhaseCounters> => {
    counts.parses = 0; counts.reads = 0;
    const started = performance.now();
    await work();
    return { parses: counts.parses, reads: counts.reads, ms: performance.now() - started };
  };
  if (options.files < 3) throw new Error('runScale requires at least 3 files.');
  let service = open();
  try {
    for (const file of initial) write(file, file.source);
    log(`  wrote ${initial.length} files`);

    const watch = sampler();
    let coldPhase: PhaseCounters;
    let peakRssMb: number;
    let maxLoopLagMs: number;
    try {
      coldPhase = await phase(() => service.refresh());
    } finally {
      ({ peakRssMb, maxLoopLagMs } = watch.stop());
    }
    const status = service.status();
    const cold = { ...coldPhase, peakRssMb, maxLoopLagMs, dbBytes: options.diskBytes?.() };
    log(`  cold index ${(cold.ms / 1000).toFixed(1)} s, ${status.files} files, ${status.symbols} symbols`);

    // Reopen the way the app does: a new service over the stored index, watching the folder. Nothing changed, so nothing may be read.
    await service.stop();
    service = open();
    const warm = await phase(async () => { await service.refresh(); service.watch(); });
    if (service.status().files !== status.files) throw new Error(`Reopening found ${service.status().files} files, not ${status.files}`);
    log(`  reopened in ${warm.ms.toFixed(0)} ms (${warm.parses} parsed, ${warm.reads} read)`);

    // Retrieval and relationships next, while the project is as generated and the folder is watched.
    const random = seeded(seed + 99);
    const sample = Array.from({ length: Math.min(sampleSize, initial.length) }, () => initial[Math.floor(random() * initial.length)]!);
    const ranksByVariant = new Map<QueryVariant, number[]>();
    const times: number[] = [];
    for (const file of sample) {
      for (const [variant, query] of Object.entries(askedVariants(file.functionName)) as Array<[QueryVariant, string]>) {
        const started = performance.now();
        const results = await service.search(query, 10);
        times.push(performance.now() - started);
        const rank = rankOf(results, symbol => symbol.path === file.path && symbol.name === file.functionName);
        (ranksByVariant.get(variant) ?? ranksByVariant.set(variant, []).get(variant)!).push(rank);
      }
    }
    const retrieval: ScaleResult['retrieval'] = {};
    for (const variant of QUERY_VARIANTS) { const ranks = ranksByVariant.get(variant); if (ranks) retrieval[variant] = rankStats(ranks); }
    const absent = absentNames(30);
    const absentTimes: number[] = [];
    let falsePositives = 0;
    for (const name of absent) {
      const started = performance.now();
      if ((await service.search(name, 10)).length) falsePositives++;
      absentTimes.push(performance.now() - started);
    }

    const imported = sample.map(file => initial.indexOf(file)).filter(i => importersOf(initial, i).length);
    let precision = 0;
    let recallSum = 0;
    for (const i of imported) {
      const truth = importersOf(initial, i).map(user => initial[user]!.path);
      const found = (await service.importers(initial[i]!.path)).importers.map(item => item.path);
      const score = setScore(found, truth);
      precision += score.precision; recallSum += score.recall;
    }
    const stats = await service.importStats();
    const resolved = Object.values(stats).reduce((sum, entry) => sum + entry.relative + entry.inferred, 0);
    const wanted = initial.reduce((sum, file) => sum + file.imports.length, 0);
    log(`  queries p50 ${summarizeLatency(times).p50.toFixed(2)} ms over ${times.length}`);

    // The changes below are applied by explicit calls, so the watcher is off: it would apply them first and the counters would not say which call paid.
    await service.stop();
    service = open();
    await service.refresh();

    // Phases that change the project, in order. Each file touched is aged to a distinct old time so the next look sees a changed stat but is not held back by the racy window.
    let round = 0;
    const unchanged = await (async (): Promise<PhaseCounters> => {
      const runs: PhaseCounters[] = [];
      for (let i = 0; i < 3; i++) runs.push(await phase(() => service.refresh()));
      const sortedMs = runs.map(run => run.ms).sort((a, b) => a - b);
      return {
        ms: sortedMs[1]!,
        parses: runs.reduce((sum, run) => sum + run.parses, 0),
        reads: runs.reduce((sum, run) => sum + run.reads, 0),
      };
    })();

    const one = initial[Math.floor(initial.length / 2)]!;
    write(one, mutate(one, project, ++round), round * 10);
    const single = await phase(() => service.refreshPaths([one.path]));

    const touched = new Set<number>([initial.indexOf(one)]);
    const choose = (count: number): GeneratedFile[] => {
      const chosen: GeneratedFile[] = [];
      while (chosen.length < count) {
        const index = Math.floor(random() * initial.length);
        if (touched.has(index)) continue;
        touched.add(index); chosen.push(initial[index]!);
      }
      return chosen;
    };
    const changedFiles = choose(Math.max(1, Math.floor(options.files * 0.05)));
    const removedFiles = choose(Math.max(1, Math.floor(options.files * 0.01)));
    ++round;
    for (const file of changedFiles) write(file, mutate(file, project, round), round * 10);
    for (const file of removedFiles) unlinkSync(join(root, file.path));
    const newFiles = project.slice(options.files);
    for (const file of newFiles) write(file, file.source);
    const batch = { ...(await phase(() => service.refresh())), changed: changedFiles.length, added: newFiles.length, removed: removedFiles.length };

    const afterCount = service.status().files;
    const expectedFiles = options.files + newFiles.length - removedFiles.length;
    if (afterCount !== expectedFiles) throw new Error(`The index holds ${afterCount} files, expected ${expectedFiles} after the batch change`);

    return {
      files: status.files, symbols: status.symbols, cold, unchanged, single, batch, warm,
      query: summarizeLatency(times), absentQuery: summarizeLatency(absentTimes), retrieval,
      negativeFalsePositives: falsePositives / absent.length,
      importers: { precision: imported.length ? precision / imported.length : 1, recall: imported.length ? recallSum / imported.length : 1, checked: imported.length },
      importsResolved: wanted ? resolved / wanted : 1,
    };
  } finally {
    await service.stop().catch(() => undefined);
    worker?.close();
    rmSync(root, { recursive: true, force: true });
  }
}

/** The size of a file and its SQLite side files. */
export function fileBytes(...paths: string[]): number {
  let total = 0;
  for (const path of paths) { try { total += statSync(path).size; } catch { /* a side file may not exist */ } }
  return total;
}
