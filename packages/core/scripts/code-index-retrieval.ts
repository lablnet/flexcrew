/**
 * Finds declarations of this repository with the index and with the regex search it replaced, and
 * scores both against answers taken from the sources themselves.
 *
 *   node scripts/run-code-index-benchmark.mjs --script retrieval --repo ../.. --out ../../artifacts/code-index-benchmark/retrieval
 *
 * Exit code 1 when a retrieval gate fails (see `retrievalFailures`).
 */
import { commandLine } from './lib/args.js';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { Workspace } from '../src/workspace/Workspace.js';
import { SymbolSearchAdapter } from '../src/tools/search/adapters/filename.js';
import { CodeIndexService } from '../src/services/codeIndex/indexing/CodeIndexService.js';
import { ParserWorker } from '../src/services/codeIndex/parsing/parserWorker.js';
import { SqliteCodeIndexStore } from '../src/services/codeIndex/store/sqliteStore.js';
import { collectDeclarations, sample, selectTargets } from '../src/services/codeIndex/benchmark/retrievalTargets.js';
import { measureSearcher, type PathSearcher } from '../src/services/codeIndex/benchmark/retrievalRun.js';
import { retrievalFailures, retrievalMarkdown } from '../src/services/codeIndex/benchmark/retrievalReport.js';

const argument = commandLine().value;
const root = resolve(argument('--repo') ?? '../..');
const out = argument('--out');
const INDEX_TARGETS = Number(argument('--targets') ?? 300);
const BASELINE_TARGETS = Number(argument('--baseline-targets') ?? 20);
const workspace = new Workspace(root);
const { unique, ambiguous } = selectTargets(collectDeclarations(root, path => workspace.isIgnored(path)));
const indexTargets = sample(unique, INDEX_TARGETS, 42);
const baselineTargets = indexTargets.slice(0, BASELINE_TARGETS);
const ambiguousSample = sample(ambiguous, 25, 43);
console.log(`${unique.length} uniquely named declarations, ${ambiguous.length} names declared in several files`);

const directory = mkdtempSync(join(tmpdir(), 'flexcrew-retrieval-'));
const worker = new ParserWorker();
const service = new CodeIndexService({ workspace, openStore: () => new SqliteCodeIndexStore(join(directory, 'index.sqlite')), enabled: () => true, parse: (path, source) => worker.parse(path, source) });
try {
  const started = Date.now();
  await service.refresh();
  service.watch();
  console.log(`indexed ${service.status().files} files in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  const searchIndex: PathSearcher = async query => { service.watch(); return (await service.search(query, 10)).map(symbol => symbol.path); };
  const index = await measureSearcher(indexTargets, ambiguousSample, searchIndex, 30);
  // Relative ranking gates need the same queries on both sides; the larger sample still gates index coverage.
  const pairedIndex = await measureSearcher(baselineTargets, ambiguousSample.slice(0, 6), searchIndex, 8);
  console.log('measured the index; now the regex search, which reads the project on every query');
  const adapter = new SymbolSearchAdapter();
  const baseline = await measureSearcher(baselineTargets, ambiguousSample.slice(0, 6), async query => (await adapter.search(query, root, '*', 100, false, workspace)).map(result => result.path), 8);
  const comparison = { repository: relative(resolve(root, '..'), root) || root, targets: indexTargets.length, baselineTargets: baselineTargets.length, ambiguousNames: ambiguousSample.length, index, pairedIndex, baseline };
  const markdown = retrievalMarkdown(comparison);
  console.log('\n' + markdown);
  if (out) {
    mkdirSync(resolve(out), { recursive: true });
    writeFileSync(join(resolve(out), 'retrieval.md'), markdown + '\n');
    writeFileSync(join(resolve(out), 'retrieval.json'), JSON.stringify(comparison, null, 2));
  }
  const failures = retrievalFailures(comparison);
  if (failures.length) { console.error('\nRetrieval gates failed:\n' + failures.map(f => '  - ' + f).join('\n')); process.exitCode = 1; }
} finally {
  await service.stop();
  worker.close();
  rmSync(directory, { recursive: true, force: true });
}
