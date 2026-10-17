import { Workspace } from '../../../workspace/Workspace.js';
import { isProtectedSkillPath } from '../../skills/SkillProtection.js';
import { INDEX_LANGUAGES, languageForPath } from '../catalog/languages.js';
import { CodeIndexPolicy } from '../discovery/indexPolicy.js';
import { discoverCodeFiles } from '../discovery/walker.js';
import { FileParseError, ParserWorker } from '../parsing/parserWorker.js';
import { CANDIDATE_LIMIT } from '../search/query.js';
import { rankCandidates, type RankingQuery } from '../search/ranker.js';
import { queryTerms } from '../search/terms.js';
import { buildImportGraph, type ImportGraph } from '../resolution/graph.js';
import { isPlainName } from '../resolution/references.js';
import type { CodeIndexStatus, CodeIndexStore, CodeSymbol, FileStamp, IndexedFile, IndexProblem, LanguageCoverage, ParsedCode, StoreChanges, SymbolFilters } from '../types.js';
import { enrichSymbols } from './enrichSymbols.js';
import { cleanRelativePath, isFileCurrent, MAX_FILE_BYTES, readCurrentSource, sourceHash } from './fileAccess.js';
import { statUnchanged } from './fileStamp.js';
import { IndexWatcher } from './indexWatcher.js';
import { buildContextBundle, collectReferences, REFERENCE_BASIS, type ReferenceSite, type ReferencesResult } from './queryHelpers.js';

export { sourceHash, type ReferenceSite, type ReferencesResult };

/** How long an index may go without a full walk. A live watcher makes missed events unlikely, not impossible. */
const FULL_CHECK_WITH_WATCHER_MS = 30_000;
const FULL_CHECK_WITHOUT_WATCHER_MS = 5_000;
/**
 * An empty answer asks for another full look (a file may have appeared that nobody reported). In a
 * project with more files than this the look costs tens of milliseconds and more, and a search for
 * a typo would pay it every time, so there it is made only when the last full look is older than
 * `EMPTY_RESULT_RECHECK_MS`.
 */
const CHEAP_FULL_LOOK_FILES = 1_000;
const EMPTY_RESULT_RECHECK_MS = 2_000;
const MAX_REPORTED_PROBLEMS = 50;
/** Progress is announced at most this often; a state change is announced at once. */
const PROGRESS_ANNOUNCE_MS = 250;
/** The enabled flag is read from disk, so a long run looks at it every so many files, not at every one. */
const ENABLED_CHECK_EVERY = 64;
/** Flush reconciled upserts/restamps to the store in batches to bound memory on large repositories. */
const BATCH_FLUSH_SIZE = 200;

/** Changes waiting to be written to the store in one transaction. Both kinds of pass fill one and write it. */
class ChangeBatch implements StoreChanges {
  upserts: IndexedFile[] = [];
  restamps: FileStamp[] = [];
  removals: string[] = [];

  /** Files to write, which is what bounds memory during a long pass. */
  get pending(): number { return this.upserts.length + this.restamps.length; }
  get isEmpty(): boolean { return !this.pending && !this.removals.length; }

  /** Record what looking at a file found: the stamp the index keeps for it, or undefined when it keeps none. */
  add(outcome: FileOutcome): FileStamp | undefined {
    if (outcome.kind === 'kept') return outcome.stamp;
    if (outcome.kind === 'restamped') { this.restamps.push(outcome.stamp); return outcome.stamp; }
    if (outcome.kind === 'indexed') { this.upserts.push(outcome.file); return stampOf(outcome.file); }
    return undefined;
  }

  /** Write everything waiting and start again empty; true when something was written. */
  flushTo(store: CodeIndexStore): boolean {
    if (this.isEmpty) return false;
    store.update(this);
    this.upserts = []; this.restamps = []; this.removals = [];
    return true;
  }
}

class CodeIndexDisabledError extends Error {
  constructor() {
    super('Code indexing disabled');
    this.name = 'CodeIndexDisabledError';
  }
}

export interface CodeIndexDependencies {
  workspace: Workspace;
  openStore(): CodeIndexStore;
  enabled(): boolean;
  parse?(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode>;
  /** Injectable parser worker for testing/DI; defaults to a dedicated `ParserWorker`. */
  parser?: ParserWorker;
  /** The clock, in milliseconds since the epoch. */
  now?(): number;
}

/** What looking at one file found. */
type FileOutcome =
  /** Its stat proves it unchanged: nothing was read and there is nothing to write. */
  | { kind: 'kept'; stamp: FileStamp }
  /** The same content under a newer stamp: only the stamp is written. */
  | { kind: 'restamped'; stamp: FileStamp }
  /** New or changed content, parsed: write it with its symbols. */
  | { kind: 'indexed'; file: IndexedFile }
  /** Present but not searchable and not stored: too large, or unreadable. */
  | { kind: 'skipped'; problem: IndexProblem }
  /** Deleted, not a file, or no longer allowed by the ignore rules. */
  | { kind: 'gone' };

/**
 * Local structural retrieval. Only metadata is cached; implementations always come from live source.
 *
 * Two ways of keeping the index current, both through one run at a time: a full pass walks the
 * project and looks at every file (stat first, so an unchanged file is never read), and a path
 * pass looks only at the files a watcher event named. A parser failure on one file is recorded
 * and the file skipped; it never stops the pass. Symbols live in the store and are fetched by
 * query; only a small stamp per file is kept in memory.
 */
export class CodeIndexService {
  private store?: CodeIndexStore;
  private run?: { promise: Promise<void>; full: boolean };
  private controller?: AbortController;
  private statusValue: CodeIndexStatus;
  private readonly parser: ParserWorker;
  private readonly watcher: IndexWatcher;
  /** What is known of each file, without its symbols. Undefined until the first pass has finished. */
  private stamps?: Map<string, FileStamp>;
  /** Files left out of the index (too large, unreadable), by path. */
  private skippedProblems = new Map<string, IndexProblem>();
  private fullCheckedAt = 0;
  private stopping?: Promise<void>;
  /** Who imports whom, derived from what the store holds; dropped whenever the store changes. */
  private graph?: ImportGraph;
  private readonly listeners = new Set<(status: CodeIndexStatus) => void>();
  private announcedAt = 0;

  constructor(private readonly deps: CodeIndexDependencies) {
    this.parser = deps.parser ?? new ParserWorker();
    this.watcher = new IndexWatcher(
      () => { void this.flush().catch(() => undefined); },
      () => { void this.stop(); },
    );
    this.statusValue = { root: deps.workspace.root, enabled: deps.enabled(), state: 'idle', files: 0, symbols: 0, processed: 0, total: 0, skipped: 0, failed: 0, problems: [], languages: [] };
  }

  /**
   * Be told whenever the status changes: a state change at once, progress a few times a second. The
   * listener is not called for the status the index has already; read `status()` for that.
   */
  onStatus(listener: (status: CodeIndexStatus) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Tell the listeners the status now, for a change the service does not make itself (a setting). */
  announce(): void {
    this.announcedAt = this.now();
    if (!this.listeners.size) return;
    const status = this.status();
    for (const listener of this.listeners) { try { listener(status); } catch { /* A listener must not stop indexing. */ } }
  }

  private announceProgress(): void {
    if (this.now() - this.announcedAt >= PROGRESS_ANNOUNCE_MS) this.announce();
  }

  private now(): number { return this.deps.now?.() ?? Date.now(); }

  status(): CodeIndexStatus {
    const enabled = this.deps.enabled();
    return { ...this.statusValue, enabled, state: this.deps.workspace.remote ? 'unsupported' : !enabled ? 'disabled' : this.statusValue.state };
  }

  /** Watch only recently used projects; idle handles close so abandoned chats do not leak workers. */
  watch(): void {
    if (!this.deps.enabled() || this.deps.workspace.remote || this.stopping) return;
    this.watcher.start(this.deps.workspace.root);
  }

  /** Look at what changed: the named paths when there are few, otherwise the whole project. */
  private flush(): Promise<void> {
    const { paths, full } = this.watcher.takeBatch(this.stamps !== undefined);
    return full ? this.refresh() : this.refreshPaths(paths);
  }

  /**
   * Walk the project and bring the index in line with it. Single-flight, and it also catches
   * external edits and branch switches without trusting events. A file is read only when its stat
   * does not prove it unchanged.
   */
  async refresh(force = false): Promise<void> {
    if (this.stopping) await this.stopping;
    if (!this.deps.enabled() || this.deps.workspace.remote) return;
    // A pass over a few paths does not cover what a full pass was asked for: wait it out.
    while (this.run && !this.run.full) await this.run.promise.catch(() => undefined);
    if (this.run) return this.run.promise;
    return this.begin(true, signal => this.reconcile(force, signal));
  }

  /** Look only at these paths (relative to the project root): the cheap way to follow an edit. */
  async refreshPaths(paths: readonly string[]): Promise<void> {
    if (this.stopping) await this.stopping;
    if (!this.deps.enabled() || this.deps.workspace.remote) return;
    while (this.run) await this.run.promise.catch(() => undefined);
    if (!this.stamps) return this.refresh();
    return this.begin(false, signal => this.applyPaths(paths, signal));
  }

  private begin(full: boolean, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
    const controller = new AbortController();
    this.controller = controller;
    const promise: Promise<void> = task(controller.signal).catch(error => {
      if (error instanceof CodeIndexDisabledError) {
        this.statusValue = { ...this.statusValue, state: 'idle', error: undefined };
        this.announce();
        return;
      }
      if (!controller.signal.aborted) {
        this.statusValue = { ...this.statusValue, state: 'error', error: error instanceof Error ? error.message : String(error) };
        // A failed pass over a few paths may have left the index behind: the next look is a full one.
        if (!full) this.watcher.markNeedFull();
        this.announce();
      }
      throw error;
    }).finally(() => {
      if (this.run?.promise === promise) { this.run = undefined; this.controller = undefined; }
      // Events that arrived while this pass ran may not be in it.
      if (this.watcher.active && !this.stopping && this.watcher.hasPending) this.watcher.scheduleFlush();
    });
    this.run = { promise, full };
    return promise;
  }

  /**
   * Decide what is true of one file. The ignore rules and the stat come first; the file is read
   * only when the stat does not prove it unchanged, and parsed only when its content did change.
   */
  private async indexFile(path: string, old: FileStamp | undefined, policy: CodeIndexPolicy, force: boolean, signal: AbortSignal): Promise<FileOutcome> {
    const ws = this.deps.workspace;
    if (!policy.allows(path)) return { kind: 'gone' };
    const resolved = ws.resolve(path);
    if (isProtectedSkillPath(resolved)) return { kind: 'gone' };
    let stat;
    try { stat = ws.io.detailsSync(resolved); }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'gone' } : { kind: 'skipped', problem: { path, reason: 'unreadable' } }; }
    if (!stat.isFile()) return { kind: 'gone' };
    if (stat.size > MAX_FILE_BYTES) return { kind: 'skipped', problem: { path, reason: 'too-large' } };
    if (!force && old && statUnchanged(old, stat)) return { kind: 'kept', stamp: old };
    // Taken before the read, so an edit made after it always has a later modification time.
    const indexedAt = this.now();
    const source = ws.readFile(path);
    if (source.startsWith('[ERROR]')) return { kind: 'skipped', problem: { path, reason: 'unreadable' } };
    const hash = sourceHash(source);
    const stamp: FileStamp = { path, hash, size: stat.size, mtimeMs: stat.mtimeMs, indexedAt };
    // The same content under a new stamp: only the stamp moves, so the file is not parsed again.
    if (!force && old && old.hash === hash) return { kind: 'restamped', stamp: { ...old, ...stamp } };
    if (source.includes('\0')) return { kind: 'indexed', file: { ...stamp, symbols: [], imports: [], problem: { reason: 'binary' } } };
    try {
      const parsed = await (this.deps.parse ?? this.parser.parse.bind(this.parser))(path, source, signal);
      return { kind: 'indexed', file: { ...stamp, imports: parsed.imports, identifiers: parsed.identifiers, symbols: enrichSymbols(path, parsed.symbols) } };
    } catch (error) {
      // One file the parser cannot read is a fact about that file. Keep it, without symbols, so it
      // is not read and parsed again until it changes; anything else (cancelled, no worker) is not.
      if (error instanceof FileParseError) return { kind: 'indexed', file: { ...stamp, symbols: [], imports: [], problem: { reason: 'parse-failed', detail: error.reason } } };
      throw error;
    }
  }

  private async reconcile(force: boolean, signal: AbortSignal): Promise<void> {
    const ws = this.deps.workspace;
    this.statusValue = { ...this.statusValue, state: 'indexing', processed: 0, total: 0, skipped: 0, failed: 0, problems: [], error: undefined };
    this.announce();
    const store = this.store ??= this.deps.openStore();
    this.watcher.clearPending();
    // What the index already knows: the last pass's result, or the store's rows after a restart.
    const previous = this.stamps ?? new Map(store.stamps().map(stamp => [stamp.path, stamp] as const));
    const policy = new CodeIndexPolicy(ws);
    const candidates = await discoverCodeFiles(ws, policy, signal);
    this.statusValue = { ...this.statusValue, total: candidates.length };
    this.announce();
    const next = new Map<string, FileStamp>();
    const batch = new ChangeBatch();
    const skipped = new Map<string, IndexProblem>();
    const flushBatch = () => { if (batch.flushTo(store)) this.graph = undefined; };
    for (const path of candidates) {
      signal.throwIfAborted();
      if (this.statusValue.processed % ENABLED_CHECK_EVERY === 0 && !this.deps.enabled()) throw new CodeIndexDisabledError();
      const outcome = await this.indexFile(path, previous.get(path), policy, force, signal);
      const stamp = batch.add(outcome);
      if (stamp) next.set(path, stamp);
      else if (outcome.kind === 'skipped') skipped.set(path, outcome.problem);
      if (batch.pending >= BATCH_FLUSH_SIZE) flushBatch();
      this.statusValue.processed++;
      this.statusValue.skipped = skipped.size;
      this.announceProgress();
      // Yield even on unchanged files so a large reconciliation can be cancelled.
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    signal.throwIfAborted();
    if (!this.deps.enabled()) throw new CodeIndexDisabledError();
    batch.removals = [...previous.keys()].filter(path => !next.has(path));
    flushBatch();
    this.publish(next, skipped, true);
  }

  /** The files these events named, and nothing else. Anything it cannot judge from a path alone is left to a full pass. */
  private async applyPaths(paths: readonly string[], signal: AbortSignal): Promise<void> {
    const ws = this.deps.workspace;
    const store = this.store!;
    const policy = new CodeIndexPolicy(ws);
    const stamps = new Map(this.stamps);
    const skipped = new Map(this.skippedProblems);
    const batch = new ChangeBatch();
    const removals = new Set<string>();
    const forget = (path: string) => { if (stamps.delete(path)) removals.add(path); skipped.delete(path); };
    for (const rawPath of new Set(paths)) {
      signal.throwIfAborted();
      const path = cleanRelativePath(ws, rawPath);
      if (path === undefined) continue;
      if (!languageForPath(path)) {
        // A folder that appeared may hold source files nobody has been told about; one that went
        // takes its files with it. A file of another kind is none of the index's business.
        let isDirectory: boolean | undefined;
        try { isDirectory = ws.io.detailsSync(ws.resolve(path)).isDirectory(); } catch { /* It is gone. */ }
        if (isDirectory) {
          if (this.run) this.run.full = true;
          return this.reconcile(false, signal);
        }
        if (isDirectory === undefined) for (const known of [...stamps.keys(), ...skipped.keys()]) if (known.startsWith(path + '/')) forget(known);
        continue;
      }
      const outcome = await this.indexFile(path, stamps.get(path), policy, false, signal);
      if (outcome.kind === 'gone') forget(path);
      else if (outcome.kind === 'skipped') { forget(path); skipped.set(path, outcome.problem); }
      else {
        skipped.delete(path);
        const stamp = batch.add(outcome);
        if (stamp) stamps.set(path, stamp);
      }
    }
    signal.throwIfAborted();
    if (!this.deps.enabled()) throw new CodeIndexDisabledError();
    // A file that came back after being forgotten in the same pass is an upsert, not a removal.
    for (const path of stamps.keys()) removals.delete(path);
    batch.removals = [...removals];
    if (batch.flushTo(store)) this.graph = undefined;
    this.publish(stamps, skipped, false);
  }

  /** Make a finished pass the state of the index. `full` also marks the time of the last complete walk. */
  private publish(stamps: Map<string, FileStamp>, skipped: Map<string, IndexProblem>, full: boolean): void {
    this.stamps = stamps;
    this.skippedProblems = skipped;
    if (full) this.fullCheckedAt = this.now();
    const recorded = [...stamps.values()].filter(stamp => stamp.problem);
    const failed = recorded.filter(stamp => stamp.problem!.reason === 'parse-failed');
    const problems = [...skipped.values(), ...recorded.map(stamp => ({ path: stamp.path, ...stamp.problem! }))].sort((a, b) => a.path.localeCompare(b.path));
    this.statusValue = {
      ...this.statusValue, state: 'ready', error: undefined, updatedAt: new Date(this.now()).toISOString(),
      files: stamps.size - recorded.length, symbols: this.store!.symbolCount(),
      skipped: problems.length - failed.length, failed: failed.length, problems: problems.slice(0, MAX_REPORTED_PROBLEMS),
      languages: this.coverage(stamps),
    };
    this.announce();
  }

  /** Files and symbols per language, with how the language was read. */
  private coverage(stamps: Map<string, FileStamp>): LanguageCoverage[] {
    const rows = new Map<string, LanguageCoverage>();
    const entry = (id: string): LanguageCoverage | undefined => {
      const language = INDEX_LANGUAGES.find(item => item.id === id);
      return language && (rows.get(id) ?? rows.set(id, { id, name: language.name, files: 0, symbols: 0, parser: language.parser }).get(id)!);
    };
    for (const stamp of stamps.values()) { const row = stamp.problem ? undefined : entry(languageForPath(stamp.path)?.id ?? ''); if (row) row.files++; }
    // The parser that read most of a language's symbols, which is the structural one wherever a grammar was missing.
    const best = new Map<string, number>();
    for (const stat of this.store!.languageStats()) {
      const row = entry(stat.language);
      if (!row) continue;
      row.symbols += stat.symbols;
      if (stat.symbols > (best.get(stat.language) ?? -1)) { best.set(stat.language, stat.symbols); row.parser = stat.parser; }
    }
    return [...rows.values()].sort((a, b) => b.files - a.files || a.name.localeCompare(b.name));
  }

  /**
   * Find symbols. The words of the query are matched against names (whatever the naming style),
   * qualified names and paths, and the best of what matches is ranked. `filters` narrow the
   * search to some kinds, languages, a folder or the exported symbols.
   */
  async search(query: string, limit = 30, filters: SymbolFilters = {}): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    if (!this.deps.enabled()) return [];
    const terms = queryTerms(query);
    if (!terms.length) return [];
    const ranking: RankingQuery = { terms, raw: query };
    let results = this.rank(ranking, limit, filters);
    if (!results.length) {
      // Nothing found may mean a file nobody was told about: one full look settles it, unless the project is big and one has just been made.
      if ((this.stamps?.size ?? 0) > CHEAP_FULL_LOOK_FILES && this.now() - this.fullCheckedAt <= EMPTY_RESULT_RECHECK_MS) return results;
      await this.refresh();
      return this.rank(ranking, limit, filters);
    }
    const stale = this.staleFiles(results.map(symbol => symbol.path));
    if (stale.length) {
      await this.refreshPaths(stale);
      results = this.rank(ranking, limit, filters);
    }
    return results;
  }

  /** A page of the project's symbols in file order, for looking through them without a search. */
  async browse(offset: number, limit: number, filters: SymbolFilters = {}): Promise<{ symbols: CodeSymbol[]; total: number }> {
    if (!this.deps.enabled()) return { symbols: [], total: 0 };
    await this.ensureReady();
    if (!this.deps.enabled() || !this.store) return { symbols: [], total: 0 };
    return this.store.list(filters, offset, limit);
  }

  /**
   * Every term must match. A query of several separate words (`queue pause`) that finds nothing
   * is retried needing only one of them; a single name (`pauseQueue`) is not, since a symbol
   * that holds only part of a name is a different thing, and finding none is the honest answer.
   */
  private rank(query: RankingQuery, limit: number, filters: SymbolFilters): CodeSymbol[] {
    const store = this.store;
    if (!store) return [];
    let candidates = store.search({ ...filters, terms: query.terms, mode: 'all', limit: CANDIDATE_LIMIT });
    if (!candidates.length && query.terms.length > 1) candidates = store.search({ ...filters, terms: query.terms, mode: 'any', limit: CANDIDATE_LIMIT });
    return rankCandidates(candidates, query, limit);
  }

  private async ensureReady(): Promise<void> {
    const interval = this.watcher.active ? FULL_CHECK_WITH_WATCHER_MS : FULL_CHECK_WITHOUT_WATCHER_MS;
    // Without OS watching every query reconciles. A periodic full check also bounds missed events.
    if (this.run) await this.run.promise;
    else if (!this.stamps || this.watcher.requiresFull || !this.watcher.active || this.now() - this.fullCheckedAt > interval) await this.refresh();
    if (this.watcher.hasPending) await this.flush();
  }

  /** The paths among these whose file is not what the index read. */
  private staleFiles(paths: readonly string[]): string[] {
    const policy = new CodeIndexPolicy(this.deps.workspace);
    return [...new Set(paths)].filter(path => !isFileCurrent(this.deps.workspace, this.stamps?.get(path), policy));
  }

  async outline(path: string): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    const ws = this.deps.workspace;
    const clean = cleanRelativePath(ws, path);
    if (clean === undefined) return [];
    if (!isFileCurrent(ws, this.stamps?.get(clean), new CodeIndexPolicy(ws))) await this.refreshPaths([clean]);
    return this.deps.enabled() ? this.store?.symbolsOf(clean) ?? [] : [];
  }

  /**
   * The exact source of a symbol, from the file as it is now. An id outlives edits that leave the
   * declaration where it is by name, so a file changed since it was indexed is looked at again
   * and the symbol is read at its new place. An id whose declaration was renamed or removed fails
   * explicitly: shifted offsets must never retrieve a different function.
   */
  async source(id: string): Promise<{ symbol: CodeSymbol; source: string; hash: string }> {
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled. Use read_file.');
    await this.ensureReady();
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled.');
    const ws = this.deps.workspace;
    const policy = new CodeIndexPolicy(ws);
    let symbol = this.store?.symbolById(id);
    if (!symbol) throw new Error('Symbol no longer exists. Search again.');
    let stamp = this.stamps?.get(symbol.path);
    let source = stamp && readCurrentSource(ws, stamp, policy);
    if (source === undefined) {
      await this.refreshPaths([symbol.path]);
      symbol = this.store?.symbolById(id);
      if (!symbol) throw new Error('Symbol no longer exists. Search again.');
      stamp = this.stamps?.get(symbol.path);
      source = stamp && readCurrentSource(ws, stamp, policy);
      if (source === undefined) throw new Error('Source changed. Search again before reading this symbol.');
    }
    return { symbol, source: source.slice(symbol.start, symbol.end), hash: stamp!.hash };
  }

  /** Bounded, source-attributed context. Related types are lexical hints, not resolved references. */
  async context(id: string, maxTokens: number): Promise<string> {
    const anchor = await this.source(id);
    const store = this.store;
    const stamps = this.stamps;
    if (!store || !stamps) throw new Error('Code index is no longer open. Search again.');
    return buildContextBundle(this.deps.workspace, store, stamps, anchor, maxTokens);
  }

  /** The import graph, built from the store when first needed after a change. */
  private importGraph(): ImportGraph {
    return this.graph ??= buildImportGraph(this.store?.allImports() ?? [], this.stamps?.keys() ?? []);
  }

  /** What a file imports: the project files it names, and the rest as written. Only languages whose imports can be matched to files are resolved. */
  async imports(path: string): Promise<{ path: string; resolved: Array<{ path: string; spec: string; kind: 'relative' | 'inferred' }>; external: string[] }> {
    if (!this.deps.enabled()) return { path, resolved: [], external: [] };
    await this.ensureReady();
    const clean = cleanRelativePath(this.deps.workspace, path);
    if (clean === undefined || !this.stamps?.has(clean)) return { path, resolved: [], external: [] };
    return { path: clean, ...this.importGraph().imports(clean) };
  }

  /**
   * How well imports are matched to files, per language: how many import edges are exact paths,
   * how many were matched by name, and how many imports stayed external. A measure of the index,
   * used by the benchmark; an external import is usually a library, not a failure.
   */
  async importStats(): Promise<Record<string, { files: number; relative: number; inferred: number; external: number }>> {
    if (!this.deps.enabled()) return {};
    await this.ensureReady();
    const graph = this.importGraph();
    const stats: Record<string, { files: number; relative: number; inferred: number; external: number }> = {};
    for (const path of this.stamps?.keys() ?? []) {
      const { resolved, external } = graph.imports(path);
      if (!resolved.length && !external.length) continue;
      const entry = stats[languageForPath(path)?.id ?? 'other'] ??= { files: 0, relative: 0, inferred: 0, external: 0 };
      entry.files++;
      entry.relative += resolved.filter(item => item.kind === 'relative').length;
      entry.inferred += resolved.filter(item => item.kind === 'inferred').length;
      entry.external += external.length;
    }
    return stats;
  }

  /** The project files that import a file (for a package or folder import, any file of the package). */
  async importers(path: string): Promise<{ path: string; importers: Array<{ path: string; spec: string; kind: 'relative' | 'inferred' }> }> {
    if (!this.deps.enabled()) return { path, importers: [] };
    await this.ensureReady();
    const clean = cleanRelativePath(this.deps.workspace, path);
    if (clean === undefined || !this.stamps?.has(clean)) return { path, importers: [] };
    return { path: clean, importers: this.importGraph().importers(clean) };
  }

  /**
   * Where a name is used. Starting from a symbol, the files read are its own, those that import its
   * file, and then others that use the same name; starting from a bare name, any file that uses it.
   * The match is on lines of current source (whole word, same case, not comment lines): it does
   * not know scopes or types, so a result in a file that does not import the definition may be an
   * unrelated symbol of the same name, and `via` says which is which.
   */
  async references(target: { id?: string; name?: string }, options: { limit?: number } = {}): Promise<ReferencesResult> {
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled. Use text_search.');
    const anchor = target.id ? await this.source(target.id) : undefined;
    await this.ensureReady();
    const name = anchor?.symbol.name ?? target.name?.trim() ?? '';
    if (!isPlainName(name)) throw new Error('Give a symbol id or a plain name (letters, digits, _ and $).');
    const store = this.store;
    const stamps = this.stamps;
    if (!store || !stamps) return { name, sites: [], totalSites: 0, filesRead: 0, moreFiles: false, basis: REFERENCE_BASIS };
    return collectReferences(this.deps.workspace, store, stamps, this.importGraph(), name, anchor?.symbol, options.limit);
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.stopping = this.closeResources().finally(() => { this.stopping = undefined; });
    return this.stopping;
  }

  private async closeResources(): Promise<void> {
    this.watcher.stop();
    this.controller?.abort();
    await this.run?.promise.catch(() => undefined);
    // The parser is kept between runs so its start-up is paid once; it goes with the rest.
    this.parser.close();
    this.store?.close();
    this.store = undefined;
    this.stamps = undefined;
    this.graph = undefined;
    this.skippedProblems = new Map();
    this.statusValue = { ...this.statusValue, state: 'idle' };
    this.announce();
  }
}

/** The stamp of a file that was just parsed. */
function stampOf(file: IndexedFile): FileStamp {
  const { symbols: _symbols, imports: _imports, ...stamp } = file;
  return stamp;
}
