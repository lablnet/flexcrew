/**
 * How many tokens an agent reads for the same job with the code index off and on, on this
 * repository, with the answer for each job taken from the sources.
 *
 *   node scripts/run-code-index-benchmark.mjs --script tokens --repo ../.. --out ../../artifacts/code-index-benchmark/tokens
 *
 * Exit code 1 when the index returns a less complete answer than reading, or far more tokens.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { getEncoding } from 'js-tiktoken';
import { commandLine } from './lib/args.js';
import { Workspace } from '../src/workspace/Workspace.js';
import { CoreTool } from '../src/tools/base.js';
import { SymbolSearchTool } from '../src/tools/search/symbolSearch.js';
import { TextSearchTool } from '../src/tools/search/textSearch.js';
import { ReadFileTool } from '../src/tools/filesystem/readFile.js';
import { CodeIndexTool } from '../src/tools/search/codeIndex.js';
import { codeIndexFor, controlCodeIndex } from '../src/services/codeIndex/runtime.js';
import { sample } from '../src/services/codeIndex/benchmark/retrievalTargets.js';
import { collectTokenTargets, pinTokenTargets, resolvePinnedTokenTargets, type DefinitionTarget, type OverviewTarget, type PinnedTokenTargets, type UsesTarget } from '../src/services/codeIndex/benchmark/tokenTargets.js';
import { summarizeTokens, tokenFailures, tokenMarkdown, type TokenObservation } from '../src/services/codeIndex/benchmark/tokenReport.js';

const cli = commandLine();
const root = path.resolve(cli.option('--repo', '../..'));
const out = cli.value('--out');
// Isolated preferences and cache, never a developer's actual index.
const temporary = fs.mkdtempSync(path.join(tmpdir(), 'flexcrew-token-benchmark-'));
process.env.FLEXCREW_HOME = path.join(temporary, 'home');
process.env.FLEXCREW_CODE_INDEX_ENABLED = 'true';

const ws = new Workspace(root);
CoreTool.setWorkspace(ws);
const tokenizer = getEncoding('cl100k_base');
const symbols = new SymbolSearchTool(); const textSearch = new TextSearchTool(); const read = new ReadFileTool(); const index = new CodeIndexTool();
const count = (text: string) => tokenizer.encode(text).length;
/** The index tool with the limits an agent gets by default. */
const codeIndex = (input: { action: 'source' | 'outline' | 'references'; symbol_id?: string; path?: string; name?: string; max_results?: number }) => index._call({ max_chars: 24000, max_tokens: 3000, ...input });
type Mode = 'off' | 'on';
type Measured = Pick<TokenObservation, 'tokens' | 'toolCalls' | 'complete'>;

/** Locate a function and read it. Without the index: symbol search, then a 60-line window from the match. */
async function readDefinition(target: DefinitionTarget, mode: Mode): Promise<Measured> {
  let payload = ''; let toolCalls = 0;
  const found = await symbols._call({ query: target.name, max_results: 5 }); payload += found; toolCalls++;
  if (mode === 'on') {
    const hit = (JSON.parse(found).symbols as Array<{ id: string; name: string; location: string }> | undefined)?.find(item => item.name.split('.').pop() === target.name && item.location.startsWith(target.path + ':'));
    if (hit) { payload += await codeIndex({ action: 'source', symbol_id: hit.id }); toolCalls++; }
  } else {
    let match = found.match(/^(.+?):(\d+):/m);
    if (!match) { const fallback = await textSearch._call({ query: target.name, max_results: 5 }); payload += fallback; toolCalls++; match = fallback.match(/^(.+?):(\d+):/m); }
    if (match) { const line = Number(match[2]); payload += await read._call({ path: match[1]!, start_line: line, end_line: line + 59 }); toolCalls++; }
  }
  return { tokens: count(payload), toolCalls, complete: payload.includes(target.needle) };
}

/** See what a file declares. Without the index the agent reads the file. */
async function fileOverview(target: OverviewTarget, mode: Mode): Promise<Measured> {
  const payload = mode === 'on' ? await codeIndex({ action: 'outline', path: target.path }) : await read._call({ path: target.path });
  return { tokens: count(payload), toolCalls: 1, complete: target.names.every(name => payload.includes(name)) };
}

/** Find where a name is used. Without the index: a text search of the whole project. */
async function findUses(target: UsesTarget, mode: Mode): Promise<Measured> {
  const payload = mode === 'on' ? await codeIndex({ action: 'references', name: target.name, max_results: 100 }) : await textSearch._call({ query: target.name, max_results: 100 });
  return { tokens: count(payload), toolCalls: 1, complete: target.files.every(file => payload.includes(file)) };
}

try {
  const all = collectTokenTargets(root, file => ws.isIgnored(file));
  // The same names are asked on every run, so a change between two runs is the index's and not the questions'.
  const pinnedFile = path.resolve(import.meta.dirname, 'code-index-token-targets.json');
  if (cli.has('--update-targets') || !fs.existsSync(pinnedFile)) {
    fs.writeFileSync(pinnedFile, JSON.stringify(pinTokenTargets(all, sample), null, 2) + '\n');
    console.log(`pinned the targets in ${path.relative(process.cwd(), pinnedFile)}`);
  }
  const { targets, missing } = resolvePinnedTokenTargets(all, JSON.parse(fs.readFileSync(pinnedFile, 'utf8')) as PinnedTokenTargets);
  const { definitions, overviews, uses } = targets;
  if (missing.length) console.warn(`${missing.length} pinned targets are no longer valid (run with --update-targets to choose again): ${missing.join(', ')}`);
  console.log(`${definitions.length} functions, ${overviews.length} files, ${uses.length} names`);
  const observations: TokenObservation[] = [];
  for (const mode of ['off', 'on'] as const) {
    await controlCodeIndex(ws, mode === 'on' ? 'enable' : 'disable');
    if (mode === 'on') await codeIndexFor(ws).refresh();
    console.log(`measuring with the index ${mode}`);
    for (const target of definitions) observations.push({ kind: 'read-definition', target: target.name, mode, ...await readDefinition(target, mode) });
    for (const target of overviews) observations.push({ kind: 'file-overview', target: target.path, mode, ...await fileOverview(target, mode) });
    for (const target of uses) observations.push({ kind: 'find-uses', target: target.name, mode, ...await findUses(target, mode) });
  }
  const summary = summarizeTokens(observations);
  const markdown = tokenMarkdown(summary, path.basename(root));
  console.log('\n' + markdown);
  if (out) {
    fs.mkdirSync(path.resolve(out), { recursive: true });
    fs.writeFileSync(path.join(path.resolve(out), 'tokens.md'), markdown + '\n');
    fs.writeFileSync(path.join(path.resolve(out), 'tokens.json'), JSON.stringify({ summary, observations }, null, 2));
  }
  const failures = tokenFailures(summary);
  if (missing.length > 0.2 * (definitions.length + overviews.length + uses.length + missing.length)) failures.push(`${missing.length} of the pinned targets no longer exist; run with --update-targets`);
  if (failures.length) { console.error('\nToken gates failed:\n' + failures.map(f => '  - ' + f).join('\n')); process.exitCode = 1; }
} finally {
  await codeIndexFor(ws).stop();
  fs.rmSync(temporary, { recursive: true, force: true });
}
