import type { Workspace } from '../../../workspace/Workspace.js';
import { estimateTokens } from '../../../utils/tokens.js';
import { CodeIndexPolicy } from '../discovery/indexPolicy.js';
import type { ImportGraph } from '../resolution/graph.js';
import { findWordLines } from '../resolution/references.js';
import type { CodeIndexStore, CodeSymbol, FileStamp } from '../types.js';
import { readBoundedSource, readCurrentSource } from './fileAccess.js';

export const REFERENCE_BASIS = 'Lines of current source that contain the name as a whole word, in the same case, outside comment lines. Not resolved by scope or type: a file that does not import the definition may use an unrelated symbol of the same name.';

const MAX_TEST_FILES = 5;
const MAX_CONTEXT_TYPES = 50;
/** Files that mention a name which a reference search reads: the definition's own file and its importers first, then others. */
const MAX_REFERENCE_FILES = 200;
const WORD_FILE_LIMIT = 300;
const SITES_PER_FILE = 5;
const DEFAULT_REFERENCES = 30;
const MAX_REFERENCES = 100;

/** A place a name is used. */
export interface ReferenceSite {
  path: string;
  line: number;
  text: string;
  /** Why the file is listed: it is the definition's own file, it imports that file, or it only uses the same name. */
  via: 'same-file' | 'imports-definition' | 'same-name';
}

export interface ReferencesResult {
  name: string;
  /** The symbol the search began from, when it began from one. */
  definition?: { id: string; path: string; line: number };
  sites: ReferenceSite[];
  /** How many matching lines there are in the files that were read, whatever was returned. */
  totalSites: number;
  filesRead: number;
  /** True when more files use the name than were read. */
  moreFiles: boolean;
  basis: string;
}

/**
 * Assemble a token-budgeted context bundle around an anchor symbol.
 * Estimates token cost incrementally per added snippet (avoiding O(N^2) re-serialization).
 */
export function buildContextBundle(
  ws: Workspace,
  store: CodeIndexStore,
  stamps: ReadonlyMap<string, FileStamp>,
  anchor: { symbol: CodeSymbol; source: string; hash: string },
  maxTokens: number,
): string {
  const id = anchor.symbol.id;
  const path = anchor.symbol.path;
  const names = new Set(anchor.symbol.signature.match(/\b[A-Z][A-Za-z0-9_]*\b/g) ?? []);
  const snippets = [anchor];
  const stem = ws.path.basename(path).replace(/\.[^.]+$/, '');
  const bundle = {
    anchor: id,
    relationBasis: 'signature names and test filenames; verify ambiguous relationships',
    imports: store.importsOf(path) ?? [],
    testCandidates: store.testFilesFor(stem, MAX_TEST_FILES),
    snippets,
    omitted: 0,
  };
  const budget = maxTokens - 16;
  let usedTokens = estimateTokens(JSON.stringify(bundle), 'openai');
  if (usedTokens > budget) {
    return JSON.stringify({ anchor: id, path, exceedsBudget: true, message: 'Implementation exceeds the context budget. Use source or read_file with line ranges.' });
  }
  const policy = new CodeIndexPolicy(ws);
  const sources = new Map<string, string | undefined>();
  for (const symbol of store.typesNamed([...names], MAX_CONTEXT_TYPES)) {
    if (symbol.id === id) continue;
    const stamp = stamps.get(symbol.path);
    if (!stamp) { bundle.omitted++; continue; }
    if (!sources.has(symbol.path)) {
      sources.set(symbol.path, readCurrentSource(ws, stamp, policy));
    }
    const source = sources.get(symbol.path);
    if (source === undefined) { bundle.omitted++; continue; }
    const entry = { symbol, source: source.slice(symbol.start, symbol.end), hash: stamp.hash };
    const entryTokens = estimateTokens(JSON.stringify(entry), 'openai') + 2;
    if (usedTokens + entryTokens > budget) { bundle.omitted++; continue; }
    snippets.push(entry);
    usedTokens += entryTokens;
  }
  return JSON.stringify(bundle);
}

/** Find lexical reference sites for a symbol or bare name, bounded by file size and read caps. */
export function collectReferences(
  ws: Workspace,
  store: CodeIndexStore,
  stamps: ReadonlyMap<string, FileStamp>,
  graph: ImportGraph,
  name: string,
  definition: CodeSymbol | undefined,
  requestedLimit?: number,
): ReferencesResult {
  const limit = Math.max(1, Math.min(MAX_REFERENCES, requestedLimit ?? DEFAULT_REFERENCES));
  const importers = new Set(definition ? graph.importers(definition.path).map(importer => importer.path) : []);
  const mentioning = store.filesWithWord(name, WORD_FILE_LIMIT) ?? [];
  const via = (path: string): ReferenceSite['via'] => (path === definition?.path ? 'same-file' : importers.has(path) ? 'imports-definition' : 'same-name');
  const candidates = [...new Set([...(definition ? [definition.path] : []), ...importers, ...mentioning])].filter(path => stamps.has(path));
  const order = { 'same-file': 0, 'imports-definition': 1, 'same-name': 2 } as const;
  candidates.sort((a, b) => order[via(a)] - order[via(b)] || a.localeCompare(b));
  const policy = new CodeIndexPolicy(ws);
  const sites: ReferenceSite[] = [];
  let totalSites = 0;
  let filesRead = 0;
  for (const path of candidates.slice(0, MAX_REFERENCE_FILES)) {
    const text = readBoundedSource(ws, path, policy);
    if (text === undefined) continue;
    filesRead++;
    const lines = findWordLines(path, text, name, path === definition?.path ? definition.line : undefined);
    totalSites += lines.length;
    for (const line of lines.slice(0, SITES_PER_FILE)) sites.push({ path, line: line.line, text: line.text, via: via(path) });
  }
  return {
    name,
    ...(definition ? { definition: { id: definition.id, path: definition.path, line: definition.line } } : {}),
    sites: sites.slice(0, limit),
    totalSites,
    filesRead,
    moreFiles: candidates.length > MAX_REFERENCE_FILES || mentioning.length >= WORD_FILE_LIMIT,
    basis: REFERENCE_BASIS,
  };
}

/**
 * What an agent reads for a references answer: the same facts as `ReferencesResult`, grouped by
 * file so each path and reason is said once, and with everything that is the usual case left out
 * (`totalSites` only when more lines match than are listed, `more` only when more files use the
 * name than were read). What the matches mean is said once, in the tool's description.
 */
export interface AgentReferences {
  definition?: string;
  files: Array<{ path: string; via: ReferenceSite['via']; lines: Array<[number, string]> }>;
  totalSites?: number;
  more?: true;
}

export function referencesForAgent(result: ReferencesResult): AgentReferences {
  const files = new Map<string, AgentReferences['files'][number]>();
  for (const site of result.sites) {
    const entry = files.get(site.path) ?? files.set(site.path, { path: site.path, via: site.via, lines: [] }).get(site.path)!;
    entry.lines.push([site.line, site.text]);
  }
  return {
    ...(result.definition ? { definition: `${result.definition.path}:${result.definition.line}` } : {}),
    files: [...files.values()],
    ...(result.totalSites > result.sites.length ? { totalSites: result.totalSites } : {}),
    ...(result.moreFiles ? { more: true as const } : {}),
  };
}
