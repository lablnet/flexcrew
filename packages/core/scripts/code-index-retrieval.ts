/**
 * Finds declarations of this repository with the index and with the regex search it replaced, and
 * scores both against answers taken from the sources themselves.
 *
 *   node scripts/run-code-index-benchmark.mjs --script retrieval --repo ../.. --out ../../artifacts/code-index-benchmark/retrieval
 *
 * Exit code 1 when a retrieval gate fails (see `retrievalFailures`).
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { Workspace } from '../src/workspace/Workspace.js';
import { SymbolSearchAdapter } from '../src/tools/search/adapters/filename.js';
import { CodeIndexService } from '../src/services/codeIndex/indexing/CodeIndexService.js';
import { ParserWorker } from '../src/services/codeIndex/parsing/parserWorker.js';
import { SqliteCodeIndexStore } from '../src/services/codeIndex/store/sqliteStore.js';
import { parseCode } from '../src/services/codeIndex/parsing/typescript/tsParser.js';
import { seeded } from '../src/services/codeIndex/benchmark/projectGenerator.js';
import { measureSearcher, type RetrievalTarget } from '../src/services/codeIndex/benchmark/retrievalRun.js';
import { retrievalFailures, retrievalMarkdown } from '../src/services/codeIndex/benchmark/retrievalReport.js';
import { squash } from '../src/services/codeIndex/search/terms.js';

const argument = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const root = resolve(argument('--repo') ?? '../..');
const out = argument('--out');
const INDEX_TARGETS = Number(argument('--targets') ?? 300);
const BASELINE_TARGETS = Number(argument('--baseline-targets') ?? 20);
const KINDS = new Set(['FunctionDeclaration', 'ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration']);

const workspace = new Workspace(root);
function sourceFiles(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'build' || workspace.isIgnored(full)) continue;
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) found.push(full);
  }
  return found;
}

// The answers: top-level declarations read straight from the compiler's tree, never from the index.
const declarations = new Map<string, Set<string>>();
for (const file of sourceFiles(root)) {
  const path = relative(root, file).replace(/\\/g, '/');
  for (const symbol of parseCode(ts, path, readFileSync(file, 'utf8')).symbols) {
    if (symbol.qualifiedName !== symbol.name || !KINDS.has(symbol.kind) || symbol.name.length < 6 || symbol.name === 'default') continue;
    (declarations.get(symbol.name) ?? declarations.set(symbol.name, new Set()).get(symbol.name)!).add(path);
  }
}
// A name must not collide with another once case and separators are ignored, or its answer is not one file.
const bySquash = new Map<string, string[]>();
for (const name of declarations.keys()) (bySquash.get(squash(name)) ?? bySquash.set(squash(name), []).get(squash(name))!).push(name);
const unique: RetrievalTarget[] = [];
const ambiguous: Array<{ name: string; paths: string[] }> = [];
for (const [name, paths] of [...declarations.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  if (bySquash.get(squash(name))!.length > 1) continue;
  if (paths.size === 1) unique.push({ name, path: [...paths][0]! });
  else if (paths.size <= 5) ambiguous.push({ name, paths: [...paths] });
}
const random = seeded(42);
function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}
const shuffled = shuffle(unique);
const indexTargets = shuffled.slice(0, INDEX_TARGETS);
const baselineTargets = indexTargets.slice(0, BASELINE_TARGETS);
const ambiguousSample = shuffle(ambiguous).slice(0, 25);
console.log(`${unique.length} uniquely named declarations, ${ambiguous.length} names declared in several files`);

const directory = mkdtempSync(join(tmpdir(), 'flexcrew-retrieval-'));
const worker = new ParserWorker();
const service = new CodeIndexService({ workspace, openStore: () => new SqliteCodeIndexStore(join(directory, 'index.sqlite')), enabled: () => true, parse: (path, source) => worker.parse(path, source) });
try {
  const started = Date.now();
  await service.refresh();
  service.watch();
  console.log(`indexed ${service.status().files} files in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  const index = await measureSearcher(indexTargets, ambiguousSample, async query => (await service.search(query, 10)).map(symbol => symbol.path), 30);
  console.log('measured the index; now the regex search, which reads the project on every query');
  const adapter = new SymbolSearchAdapter();
  const baseline = await measureSearcher(baselineTargets, ambiguousSample.slice(0, 6), async query => (await adapter.search(query, root, '*', 100, false, workspace)).map(result => result.path), 8);
  const comparison = { repository: relative(resolve(root, '..'), root) || root, targets: indexTargets.length, baselineTargets: baselineTargets.length, ambiguousNames: ambiguousSample.length, index, baseline };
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
