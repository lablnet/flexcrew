import { mkdirSync, mkdtempSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Workspace } from '../../../workspace/Workspace.js';
import { CodeIndexService } from '../indexing/CodeIndexService.js';
import { ParserWorker } from '../parsing/parserWorker.js';
import type { CodeIndexStore, ParsedCode } from '../types.js';
import { setScore } from './metrics.js';
import { generateProject, importersOf, mutate, seeded, type GeneratedFile } from './projectGenerator.js';
import { measureSearcher } from './retrievalRun.js';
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
  /** How many declarations are asked for, in each way. */
  queries?: number;
  log?: (message: string) => void;
}

/** Every file's mtime is set this far back so the stat check may trust it (the racy window is 2 s). */
const AGE_SECONDS = 3600;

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

/** A generated project on disk, with counters for what the index parses and reads of it. */
class ScaleProject {
  readonly root = mkdtempSync(join(tmpdir(), 'flexcrew-scale-'));
  readonly counts = { parses: 0, reads: 0 };

  constructor(private readonly openStore: () => CodeIndexStore, private readonly parse: (path: string, source: string) => Promise<ParsedCode>) {}

  /** A new service over the same folder and store. */
  open(): CodeIndexService {
    const workspace = new Workspace(this.root);
    const readFile = workspace.readFile.bind(workspace);
    workspace.readFile = (...args: Parameters<Workspace['readFile']>) => { this.counts.reads++; return readFile(...args); };
    return new CodeIndexService({ workspace, openStore: this.openStore, enabled: () => true, parse: async (path, source) => { this.counts.parses++; return this.parse(path, source); } });
  }

  /** Write a file with an old modification time; `extraAge` keeps each edit's time distinct from the one before. */
  write(file: GeneratedFile, source: string, extraAge = 0): void {
    mkdirSync(dirname(join(this.root, file.path)), { recursive: true });
    writeFileSync(join(this.root, file.path), source);
    const when = Date.now() / 1000 - AGE_SECONDS - extraAge;
    utimesSync(join(this.root, file.path), when, when);
  }

  remove(file: GeneratedFile): void { unlinkSync(join(this.root, file.path)); }

  /** Run one phase and report what it cost. */
  async phase(work: () => Promise<void>): Promise<PhaseCounters> {
    this.counts.parses = 0; this.counts.reads = 0;
    const started = performance.now();
    await work();
    return { parses: this.counts.parses, reads: this.counts.reads, ms: performance.now() - started };
  }

  dispose(): void { rmSync(this.root, { recursive: true, force: true }); }
}

/** Who imports a file, asked of the index and compared with how the project was generated. */
async function measureImporters(service: CodeIndexService, project: readonly GeneratedFile[], sample: readonly GeneratedFile[]): Promise<ScaleResult['importers']> {
  let precision = 0; let recall = 0; let checked = 0;
  for (const file of sample) {
    const index = project.indexOf(file);
    const users = importersOf(project, index);
    if (!users.length) continue;
    const found = (await service.importers(file.path)).importers.map(item => item.path);
    const score = setScore(found, users.map(user => project[user]!.path));
    precision += score.precision; recall += score.recall; checked++;
  }
  return { precision: checked ? precision / checked : 1, recall: checked ? recall / checked : 1, checked };
}

/** The share of the relative imports the project was generated with that the index resolved to a file. */
async function measureResolution(service: CodeIndexService, project: readonly GeneratedFile[]): Promise<number> {
  const resolved = Object.values(await service.importStats()).reduce((sum, entry) => sum + entry.relative + entry.inferred, 0);
  const wanted = project.reduce((sum, file) => sum + file.imports.length, 0);
  return wanted ? Math.min(1, resolved / wanted) : 1;
}

/** Pick `count` files nobody picked before. */
function pickUnused(files: readonly GeneratedFile[], used: Set<number>, count: number, random: () => number): GeneratedFile[] {
  const chosen: GeneratedFile[] = [];
  while (chosen.length < count) {
    const index = Math.floor(random() * files.length);
    if (used.has(index)) continue;
    used.add(index); chosen.push(files[index]!);
  }
  return chosen;
}

/**
 * Builds a generated project on disk and measures one index over it, phase by phase. The
 * deterministic counters (files parsed, files read) are what a gate may rely on; times and memory
 * are reported. Ground truth comes from how the project was generated, never from the index.
 */
export async function runScale(options: ScaleOptions): Promise<ScaleResult> {
  const log = options.log ?? (() => undefined);
  const seed = options.seed ?? 1;
  const random = seeded(seed + 99);
  const added = Math.max(1, Math.floor(options.files * 0.01));
  // Generated together so the files added later are the project's next files.
  const all = generateProject(options.files + added, { seed });
  const initial = all.slice(0, options.files);
  const worker = options.parse ? undefined : new ParserWorker();
  const project = new ScaleProject(options.openStore, options.parse ?? ((path, source) => worker!.parse(path, source)));
  let service = project.open();
  try {
    for (const file of initial) project.write(file, file.source);
    log(`  wrote ${initial.length} files`);

    const watch = sampler();
    const coldPhase = await project.phase(() => service.refresh());
    const cold = { ...coldPhase, ...watch.stop(), dbBytes: options.diskBytes?.() };
    const { files, symbols } = service.status();
    log(`  cold index ${(cold.ms / 1000).toFixed(1)} s, ${files} files, ${symbols} symbols`);

    // Reopen the way the app does: a new service over the stored index, watching the folder. Nothing changed, so nothing may be read.
    await service.stop();
    service = project.open();
    const warm = await project.phase(async () => { await service.refresh(); service.watch(); });
    if (service.status().files !== files) throw new Error(`Reopening found ${service.status().files} files, not ${files}`);
    log(`  reopened in ${warm.ms.toFixed(0)} ms (${warm.parses} parsed, ${warm.reads} read)`);

    // Retrieval and relationships while the project is as generated and the folder is watched.
    const sample = Array.from({ length: Math.min(options.queries ?? 200, initial.length) }, () => initial[Math.floor(random() * initial.length)]!);
    const targets = sample.map(file => ({ name: file.functionName, path: file.path }));
    // Using the index keeps its watcher alive, as every tool call does in the app; one that is left alone stops after a minute.
    const asked = await measureSearcher(targets, [], async query => { service.watch(); return (await service.search(query, 10)).map(symbol => symbol.path); }, 30);
    const importers = await measureImporters(service, initial, sample);
    const importsResolved = await measureResolution(service, initial);
    log(`  queries p50 ${asked.latency.p50.toFixed(2)} ms over ${asked.latency.count}`);

    // The changes below are applied by explicit calls, so the watcher is off: it would apply them first and the counters would not say which call paid.
    await service.stop();
    service = project.open();
    await service.refresh();
    const unchanged = await (async () => { let last!: PhaseCounters; for (let i = 0; i < 3; i++) last = await project.phase(() => service.refresh()); return last; })();

    // Each edited file gets its own old time, so the next look sees a changed stat but the racy window does not hold it back.
    const used = new Set<number>();
    const [one] = pickUnused(initial, used, 1, random);
    project.write(one!, mutate(one!, all, 1), 10);
    const single = await project.phase(() => service.refreshPaths([one!.path]));

    const changedFiles = pickUnused(initial, used, Math.max(1, Math.floor(options.files * 0.05)), random);
    const removedFiles = pickUnused(initial, used, Math.max(1, Math.floor(options.files * 0.01)), random);
    changedFiles.forEach(file => project.write(file, mutate(file, all, 2), 20));
    removedFiles.forEach(file => project.remove(file));
    const newFiles = all.slice(options.files);
    newFiles.forEach(file => project.write(file, file.source));
    const batch = { ...(await project.phase(() => service.refresh())), changed: changedFiles.length, added: newFiles.length, removed: removedFiles.length };
    const expected = options.files + newFiles.length - removedFiles.length;
    if (service.status().files !== expected) throw new Error(`The index holds ${service.status().files} files, expected ${expected} after the batch change`);

    return {
      files, symbols, cold, unchanged, single, batch, warm,
      query: asked.latency, absentQuery: asked.absentLatency, retrieval: Object.fromEntries(Object.entries(asked.variants).map(([variant, row]) => [variant, row.stats])),
      negativeFalsePositives: asked.falsePositives, importers, importsResolved,
    };
  } finally {
    await service.stop().catch(() => undefined);
    worker?.close();
    project.dispose();
  }
}

/** The size of a file and its SQLite side files. */
export function fileBytes(...paths: string[]): number {
  let total = 0;
  for (const path of paths) { try { total += statSync(path).size; } catch { /* a side file may not exist */ } }
  return total;
}
