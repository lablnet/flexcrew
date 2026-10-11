import { wholeWordPattern } from '../src/services/codeIndex/search/wholeWord.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { getEncoding } from 'js-tiktoken';
import { Workspace } from '../src/workspace/Workspace.js';
import { CoreTool } from '../src/tools/base.js';
import { SymbolSearchTool } from '../src/tools/search/symbolSearch.js';
import { ReadFileTool } from '../src/tools/filesystem/readFile.js';
import { TextSearchTool } from '../src/tools/search/textSearch.js';
import { LANGUAGE_FIXTURES } from '../tests/unit/codeIndex/languageFixtures.js';
import { CodeIndexTool } from '../src/tools/search/codeIndex.js';
import { codeIndexFor, controlCodeIndex } from '../src/services/codeIndex/runtime.js';
import { retrievalMarkdown, summarizeRetrieval, type RetrievalMeasurement } from '../src/services/codeIndex/benchmark/benchmarkReport.js';
import { commandLine } from './lib/args.js';
import { agentMarkdown, type AgentRun } from '../src/services/codeIndex/benchmark/agentReport.js';
import { verifyCodeIndexSqlite } from './code-index-sqlite-check.js';
import { getProjectSlug } from '../src/paths/flexcrewPaths.js';

const cli = commandLine();
const args = process.argv.slice(2);
const option = cli.option;
const repetitions = Number(option('--repeat', '3'));
if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 20) throw new Error('--repeat must be between 1 and 20');
const output = path.resolve(option('--out', '../../artifacts/code-index-benchmark'));
const temporary = fs.mkdtempSync(path.join(tmpdir(), 'flexcrew-code-benchmark-'));
let ws: Workspace | undefined;
try {
// Every invocation gets isolated preferences and cache, never a developer's actual index.
process.env.FLEXCREW_HOME = path.join(temporary, 'home');
process.env.FLEXCREW_CODE_INDEX_ENABLED = 'true';
verifyCodeIndexSqlite(temporary);
const repository = option('--repo', '');
const root = repository ? path.resolve(repository) : path.join(temporary, 'project');
if (!repository) fs.mkdirSync(root);
const tokenizer = getEncoding('cl100k_base');
const symbols = new SymbolSearchTool(); const read = new ReadFileTool(); const index = new CodeIndexTool();
const textSearch = new TextSearchTool();
const multilingual = args.includes('--languages') && !repository;
const languageCases = LANGUAGE_FIXTURES.map(fixture => {
  const name = fixture.name + '_' + fixture.language + '_lookup';
  const replace = (source: string) => source.replace(wholeWordPattern(fixture.name, 'gu'), name);
  return { file: fixture.file, name, expected: replace(fixture.target), source: ('prefix' in fixture ? fixture.prefix : '') + replace(fixture.target) + fixture.suffix };
});
const tasks = repository ? [
  { file: 'packages/core/src/paths/flexcrewPaths.ts', name: 'getProjectSlug', expected: ".digest('hex').slice(0, 8)" },
  { file: 'packages/core/src/services/settings/agentConfig.ts', name: 'desktopAgentConfig', expected: 'persistHistory: p.persistHistory' },
  { file: 'packages/core/src/services/voice/speechRate.ts', name: 'clampSpeechRate', expected: 'SPEECH_RATE_MAX' },
  { file: 'packages/core/src/services/session/conversationBranches.ts', name: 'ensureMessageIds', expected: 'message.id' },
] : multilingual ? languageCases : [
  { file: 'queue.ts', name: 'nextPending', expected: 'return paused ? null : pending[0] ?? null;' },
  { file: 'billing.js', name: 'totalAmount', expected: 'return items.reduce((sum, item) => sum + item.amount, 0);' },
  { file: 'view.tsx', name: 'QueueView', expected: 'return <div>{items.length}</div>;' },
  { file: 'label.jsx', name: 'CountLabel', expected: 'return <span>{count}</span>;' },
];
const sources = [
  'export function nextPending(pending: string[], paused: boolean) {\n  return paused ? null : pending[0] ?? null;\n}',
  'export function totalAmount(items) {\n  return items.reduce((sum, item) => sum + item.amount, 0);\n}',
  'export function QueueView({ items }: { items: string[] }) {\n  return <div>{items.length}</div>;\n}',
  'export function CountLabel({ count }) {\n  return <span>{count}</span>;\n}',
];
for (let i = 0; !repository && i < tasks.length; i++) {
  if (multilingual) { fs.writeFileSync(path.join(root, tasks[i]!.file), languageCases[i]!.source); continue; }
  const filler = Array.from({ length: 35 }, (_, n) => `export function helper${n}(value) {\n  const previous = value;\n  const result = previous + ${n};\n  return result;\n}`).join('\n\n');
  fs.writeFileSync(path.join(root, tasks[i]!.file), sources[i] + '\n\n' + filler);
}
const corpusHash = createHash('sha256').update(tasks.map(task => fs.readFileSync(path.join(root, task.file), 'utf8')).join('\0')).digest('hex');
ws = new Workspace(root); CoreTool.setWorkspace(ws);
const rows: RetrievalMeasurement[] = [];
const start = performance.now();
await controlCodeIndex(ws, 'enable'); await codeIndexFor(ws).refresh();
const coldIndexMs = performance.now() - start;
const indexed = codeIndexFor(ws).status();
const cacheDirectory = path.join(temporary, 'home', 'projects', getProjectSlug(ws.canonicalPath(ws.root)), 'code-index');
// An unchanged project is the common case: every query and every watcher event ends in one of these.
const unchangedTimes: number[] = [];
for (let run = 0; run < 3; run++) { const unchangedStart = performance.now(); await codeIndexFor(ws).refresh(); unchangedTimes.push(performance.now() - unchangedStart); }
const unchangedRefreshMs = unchangedTimes.sort((a, b) => a - b)[1]!;
// What the index knows about how the project's files import each other, and where a name is used.
const importStats = await codeIndexFor(ws).importStats();
const referenceCases: Array<{ name: string; file: string; milliseconds: number; sites: number; fileRecall: number; groundTruthFiles: number; returnedFiles: number }> = [];
if (repository) {
  const service = codeIndexFor(ws);
  // The truth, found without the index: parse every TypeScript and JavaScript file once and keep
  // each file's identifier set. (A name inside a string or a comment is not a use.)
  const { typescript } = await import('../src/services/codeIndex/benchmark/typescriptModule.js');
  const { parseCode } = await import('../src/services/codeIndex/parsing/typescript/tsParser.js');
  const fileIdentifiers = new Map<string, Set<string>>();
  for (const file of ws.listFiles('.', false)) {
    if (/\.[cm]?[jt]sx?$/.test(file)) {
      fileIdentifiers.set(file, new Set(parseCode(typescript, file, ws.readFile(file)).identifiers ?? []));
    }
  }
  for (const task of tasks) {
    const symbol = (await service.search(task.name, 5, { pathPrefix: task.file }))[0];
    if (!symbol) continue;
    const referencesStart = performance.now();
    const found = await service.references({ id: symbol.id }, { limit: 100 });
    const milliseconds = performance.now() - referencesStart;
    const truth = new Set<string>();
    for (const [file, identifiers] of fileIdentifiers) {
      if (file !== symbol.path && identifiers.has(task.name)) truth.add(file);
    }
    const returned = new Set(found.sites.map(site => site.path));
    referenceCases.push({ name: task.name, file: task.file, milliseconds, sites: found.totalSites, groundTruthFiles: truth.size, returnedFiles: returned.size, fileRecall: truth.size ? [...truth].filter(file => returned.has(file)).length / truth.size : 1 });
  }
}
const indexDiskBytes = fs.readdirSync(cacheDirectory).reduce((sum, file) => sum + fs.statSync(path.join(cacheDirectory, file)).size, 0);

  for (let iteration = 1; iteration <= repetitions; iteration++) {
    // Alternate order to reduce systematic filesystem/parser warming bias.
    for (const mode of iteration % 2 ? ['off', 'on'] as const : ['on', 'off'] as const) {
      await controlCodeIndex(ws, mode === 'on' ? 'enable' : 'disable');
      if (mode === 'on') await codeIndexFor(ws).refresh();
      for (const task of tasks) {
        const started = performance.now(); let payload = ''; let toolCalls = 0; let error: string | undefined;
        try {
          const found = await symbols._call({ query: task.name, max_results: 5 }); payload += found; toolCalls++;
          if (mode === 'on') {
            const result = JSON.parse(found);
            if (result.engine !== 'index') throw new Error('Indexed lookup fell back; not a valid indexed measurement');
            if (result.symbols[0]?.name.split('.').pop() !== task.name || !result.symbols[0]?.location.startsWith(task.file + ':')) throw new Error('Indexed result identified the wrong definition');
            payload += await index._call({ action: 'source', symbol_id: result.symbols[0].id, max_chars: 24000, max_tokens: 3000 }); toolCalls++;
          } else {
            let match = found.match(/^(.+?):(\d+):/m);
            if (!match) {
              const fallback = await textSearch._call({ query: task.name, max_results: 5 }); payload += fallback; toolCalls++;
              match = fallback.match(/^(.+?):(\d+):/m);
            }
            if (!match) throw new Error('Baseline symbol search did not locate a definition');
            if (match[1] !== task.file) throw new Error('Baseline identified the wrong file');
            const line = Number(match[2]);
            // A baseline already using selective reads, never the inflated read-everything ceiling.
            payload += await read._call({ path: match[1]!, start_line: line, end_line: line + 59 }); toolCalls++;
            if (codeIndexFor(ws).status().state !== 'disabled') throw new Error('Off run accessed an enabled index');
          }
        } catch (cause) { error = cause instanceof Error ? cause.message : String(cause); }
        rows.push({ task: task.name, iteration, mode, success: !error && payload.includes(task.expected), tokens: tokenizer.encode(payload).length, milliseconds: performance.now() - started, toolCalls, error });
      }
    }
  }
  // Verify the native SQLite cache survives a closed connection, then measure an actual update.
  await codeIndexFor(ws).stop(); await controlCodeIndex(ws, 'enable'); await codeIndexFor(ws).refresh();
  const updateStart = performance.now();
  if (!repository) fs.appendFileSync(path.join(root, multilingual ? 'added.ts' : 'queue.ts'), '\nexport function addedAfterIndexing() { return true; }\n');
  const updated = repository ? null : await codeIndexFor(ws).search('addedAfterIndexing');
  const incrementalUpdateMs = performance.now() - updateStart;
  // The same kind of edit followed by a watcher's way: look at the one path that changed.
  const pathFile = multilingual ? 'added.ts' : 'queue.ts';
  const pathStart = performance.now();
  if (!repository) { fs.appendFileSync(path.join(root, pathFile), '\nexport function addedThroughPath() { return true; }\n'); await codeIndexFor(ws).refreshPaths([pathFile]); }
  const pathUpdateMs = performance.now() - pathStart;
  const pathUpdated = repository ? null : await codeIndexFor(ws).search('addedThroughPath');
  const summary = summarizeRetrieval(rows);
  const report: Record<string, unknown> = { kind: 'deterministic-retrieval', corpus: repository ? 'FlexCrew working repository (read only)' : multilingual ? 'multi-language declaration fixtures' : 'generated fixture', createdAt: new Date().toISOString(), environment: { node: process.versions.node, electron: process.versions.electron, platform: process.platform, arch: process.arch }, corpusHash, repetitions, tokenizer: 'cl100k_base', baseline: 'Actual symbol_search, text_search fallback when needed, and read_file with a 60-line window', coldIndexMs, indexedFiles: indexed.files, indexedSymbols: indexed.symbols, importStats, referenceCases, skippedFiles: indexed.skipped, failedFiles: indexed.failed, unchangedRefreshMs, pathUpdateMs: repository ? null : pathUpdateMs, pathUpdatePassed: pathUpdated ? pathUpdated.length === 1 : null, indexDiskBytes, processRssBytes: process.memoryUsage().rss, memoryBasis: 'Whole benchmark process snapshot, including tokenizer and tools; not isolated index overhead.', incrementalUpdateMs: repository ? null : incrementalUpdateMs, incrementalUpdatePassed: updated ? updated.length === 1 : null, summary, rows };
  if (args.includes('--agent')) {
    const { runAgentBenchmarks } = await import('./code-index-agent-benchmark.js');
    report.agent = await runAgentBenchmarks(temporary, repetitions, option('--model', ''));
  }
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(output, 'results.md'), retrievalMarkdown(rows).replace('a generated fixture corpus', repository ? 'the FlexCrew working repository' : 'a generated fixture corpus') + `\nInitial index: ${coldIndexMs.toFixed(2)} ms. Refresh of an unchanged project: ${unchangedRefreshMs.toFixed(2)} ms (median of 3). Incremental update: ${repository ? 'not run on the working repository' : incrementalUpdateMs.toFixed(2) + ' ms, one changed path: ' + pathUpdateMs.toFixed(2) + ' ms'}.\nFiles skipped: ${indexed.skipped}, files the parser failed on: ${indexed.failed}.\n` + (report.agent ? '\n' + agentMarkdown(report.agent as AgentRun[], option('--model', '')) + '\n' : ''));
  console.log(JSON.stringify({ output, summary, coldIndexMs, unchangedRefreshMs, incrementalUpdateMs, pathUpdateMs }, null, 2));
  const agents = report.agent as Array<{ success: boolean }> | undefined;
  if (rows.some(row => !row.success) || (updated && updated.length !== 1) || (pathUpdated && pathUpdated.length !== 1) || agents?.some(row => !row.success)) process.exitCode = 1;
} finally {
  if (ws) await codeIndexFor(ws).stop().catch(() => undefined);
  fs.rmSync(temporary, { recursive: true, force: true });
}
