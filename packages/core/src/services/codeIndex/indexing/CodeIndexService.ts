import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { Workspace } from '../../../workspace/Workspace.js';
import { estimateTokens } from '../../../utils/tokens.js';
import { languageForPath } from '../catalog/languages.js';
import { CodeIndexPolicy } from '../discovery/indexPolicy.js';
import { discoverCodeFiles } from '../discovery/walker.js';
import { FileParseError, ParserWorker } from '../parsing/parserWorker.js';
import { rankSymbols } from '../search/ranker.js';
import type { CodeIndexStatus, CodeIndexStore, CodeSymbol, IndexedFile, IndexProblem, ParsedCode } from '../types.js';
import { classifyChange, normalizeChangedPath } from './changes.js';
import { statUnchanged } from './fileStamp.js';

export const sourceHash = (source: string): string => createHash('sha256').update(source).digest('hex');

const MAX_FILE_BYTES = 1_000_000;
/** Events collected before the watcher looks at them together, so a save that writes twice is one look. */
const CHANGE_DEBOUNCE_MS = 300;
/** More changed paths than this (a branch switch, a generator) are cheaper to find by walking the tree. */
const MAX_INCREMENTAL_PATHS = 200;
/** How long an index may go without a full walk. A live watcher makes missed events unlikely, not impossible. */
const FULL_CHECK_WITH_WATCHER_MS = 30_000;
const FULL_CHECK_WITHOUT_WATCHER_MS = 5_000;
const MAX_REPORTED_PROBLEMS = 50;
/** The enabled flag is read from disk, so a long run looks at it every so many files, not at every one. */
const ENABLED_CHECK_EVERY = 64;
const TYPE_KINDS = ['ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration'];

export interface CodeIndexDependencies {
  workspace: Workspace;
  openStore(): CodeIndexStore;
  enabled(): boolean;
  parse?(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode>;
  /** The clock, in milliseconds since the epoch. */
  now?(): number;
}

/** What looking at one file found. */
type FileOutcome =
  /** Its stat proves it unchanged: nothing was read and there is nothing to write. */
  | { kind: 'kept'; file: IndexedFile }
  /** New, changed, or the same content with a newer stamp: write it. */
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
 * and the file skipped; it never stops the pass.
 */
export class CodeIndexService {
  private store?: CodeIndexStore;
  private run?: { promise: Promise<void>; full: boolean };
  private controller?: AbortController;
  private statusValue: CodeIndexStatus;
  private readonly parser = new ParserWorker();
  private watcher?: FSWatcher;
  private debounce?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private snapshot?: IndexedFile[];
  private byPath = new Map<string, IndexedFile>();
  /** Files left out of the index (too large, unreadable), by path. */
  private skippedProblems = new Map<string, IndexProblem>();
  /** Changed paths a watcher reported and no pass has looked at yet. */
  private readonly pending = new Set<string>();
  /** Something changed that only a full pass can sort out. */
  private needFull = false;
  private fullCheckedAt = 0;
  private stopping?: Promise<void>;

  constructor(private readonly deps: CodeIndexDependencies) {
    this.statusValue = { root: deps.workspace.root, enabled: deps.enabled(), state: 'idle', files: 0, symbols: 0, processed: 0, total: 0, skipped: 0, failed: 0, problems: [] };
  }

  private now(): number { return this.deps.now?.() ?? Date.now(); }

  status(): CodeIndexStatus {
    const enabled = this.deps.enabled();
    return { ...this.statusValue, enabled, state: this.deps.workspace.remote ? 'unsupported' : !enabled ? 'disabled' : this.statusValue.state };
  }

  /** Watch only recently used projects; idle handles close so abandoned chats do not leak workers. */
  watch(): void {
    if (!this.deps.enabled() || this.deps.workspace.remote || this.stopping) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.stop(), 60_000);
    this.idle.unref();
    if (this.watcher) return;
    try {
      this.watcher = watch(this.deps.workspace.root, { recursive: true }, (_event, filename) => this.noteChange(filename));
      this.watcher.unref();
      this.watcher.on('error', () => { this.watcher?.close(); this.watcher = undefined; });
    } catch { /* Retrieval still reconciles on every request if OS watching is unavailable. */ }
  }

  /** Remember what a file system event touched and look at it shortly, together with its neighbours. */
  private noteChange(filename: string | null): void {
    if (filename === null) this.needFull = true;
    else {
      const kind = classifyChange(String(filename));
      if (kind === 'ignore') return;
      if (kind === 'rules') this.needFull = true;
      else this.pending.add(normalizeChangedPath(String(filename)));
    }
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.flush().catch(() => undefined), CHANGE_DEBOUNCE_MS);
    this.debounce.unref();
  }

  /** Look at what changed: the named paths when there are few, otherwise the whole project. */
  private flush(): Promise<void> {
    const paths = [...this.pending];
    const full = this.needFull || !this.snapshot || paths.length > MAX_INCREMENTAL_PATHS;
    this.pending.clear();
    this.needFull = false;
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
    if (!this.snapshot) return this.refresh();
    return this.begin(false, signal => this.applyPaths(paths, signal));
  }

  private begin(full: boolean, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
    const controller = new AbortController();
    this.controller = controller;
    const promise: Promise<void> = task(controller.signal).catch(error => {
      if (!controller.signal.aborted) {
        this.statusValue = { ...this.statusValue, state: 'error', error: error instanceof Error ? error.message : String(error) };
        // A failed pass over a few paths may have left the index behind: the next look is a full one.
        if (!full) this.needFull = true;
      }
      throw error;
    }).finally(() => {
      if (this.run?.promise === promise) { this.run = undefined; this.controller = undefined; }
      // Events that arrived while this pass ran may not be in it.
      if (this.watcher && !this.stopping && (this.pending.size || this.needFull)) this.scheduleFlush();
    });
    this.run = { promise, full };
    return promise;
  }

  /**
   * Decide what is true of one file. The ignore rules and the stat come first; the file is read
   * only when the stat does not prove it unchanged, and parsed only when its content did change.
   */
  private async indexFile(path: string, old: IndexedFile | undefined, policy: CodeIndexPolicy, force: boolean, signal: AbortSignal): Promise<FileOutcome> {
    const ws = this.deps.workspace;
    if (!policy.allows(path)) return { kind: 'gone' };
    let stat;
    try { stat = ws.io.detailsSync(ws.resolve(path)); }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'gone' } : { kind: 'skipped', problem: { path, reason: 'unreadable' } }; }
    if (!stat.isFile()) return { kind: 'gone' };
    if (stat.size > MAX_FILE_BYTES) return { kind: 'skipped', problem: { path, reason: 'too-large' } };
    if (!force && old && statUnchanged(old, stat)) return { kind: 'kept', file: old };
    // Taken before the read, so an edit made after it always has a later modification time.
    const indexedAt = this.now();
    const source = ws.readFile(path);
    if (source.startsWith('[ERROR]')) return { kind: 'skipped', problem: { path, reason: 'unreadable' } };
    const hash = sourceHash(source);
    const stamp = { size: stat.size, mtimeMs: stat.mtimeMs, indexedAt };
    // The same content under a new stamp: only the stamp moves, so the file is not parsed again.
    if (!force && old && old.hash === hash) return { kind: 'indexed', file: { ...old, ...stamp } };
    if (source.includes('\0')) return { kind: 'indexed', file: { path, hash, ...stamp, symbols: [], imports: [], problem: { reason: 'binary' } } };
    try {
      const parsed = await (this.deps.parse ?? this.parser.parse.bind(this.parser))(path, source, signal);
      return { kind: 'indexed', file: { path, hash, ...stamp, imports: parsed.imports, symbols: parsed.symbols.map(symbol => ({ ...symbol, id: sourceHash(`${symbol.id}:${hash}`).slice(0, 24) })) } };
    } catch (error) {
      // One file the parser cannot read is a fact about that file. Keep it, without symbols, so it
      // is not read and parsed again until it changes; anything else (cancelled, no worker) is not.
      if (error instanceof FileParseError) return { kind: 'indexed', file: { path, hash, ...stamp, symbols: [], imports: [], problem: { reason: 'parse-failed', detail: error.reason } } };
      throw error;
    }
  }

  private async reconcile(force: boolean, signal: AbortSignal): Promise<void> {
    const ws = this.deps.workspace;
    this.statusValue = { ...this.statusValue, state: 'indexing', processed: 0, total: 0, skipped: 0, failed: 0, problems: [], error: undefined };
    this.store ??= this.deps.openStore();
    this.pending.clear();
    this.needFull = false;
    // What the index already knows: the last pass's result, or the store's rows after a restart.
    const previous = this.snapshot ? this.byPath : new Map(this.store.files().map(file => [file.path, file]));
    const policy = new CodeIndexPolicy(ws);
    const candidates = await discoverCodeFiles(ws, policy, signal);
    this.statusValue = { ...this.statusValue, total: candidates.length };
    const next: IndexedFile[] = [];
    const upserts: IndexedFile[] = [];
    const skipped = new Map<string, IndexProblem>();
    for (const path of candidates) {
      signal.throwIfAborted();
      if (this.statusValue.processed % ENABLED_CHECK_EVERY === 0 && !this.deps.enabled()) throw new Error('Code indexing disabled');
      const outcome = await this.indexFile(path, previous.get(path), policy, force, signal);
      if (outcome.kind === 'kept') next.push(outcome.file);
      else if (outcome.kind === 'indexed') { next.push(outcome.file); upserts.push(outcome.file); }
      else if (outcome.kind === 'skipped') skipped.set(path, outcome.problem);
      this.statusValue.processed++;
      this.statusValue.skipped = skipped.size;
      // Yield even on unchanged files so a large reconciliation can be cancelled.
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    signal.throwIfAborted();
    if (!this.deps.enabled()) throw new Error('Code indexing disabled');
    const kept = new Set(next.map(file => file.path));
    const removals = [...previous.keys()].filter(path => !kept.has(path));
    if (upserts.length || removals.length) this.store.update(upserts, removals);
    this.publish(next, skipped, true);
  }

  /** The files these events named, and nothing else. Anything it cannot judge from a path alone is left to a full pass. */
  private async applyPaths(paths: readonly string[], signal: AbortSignal): Promise<void> {
    const ws = this.deps.workspace;
    const policy = new CodeIndexPolicy(ws);
    const files = new Map(this.byPath);
    const skipped = new Map(this.skippedProblems);
    const upserts: IndexedFile[] = [];
    const removals = new Set<string>();
    const forget = (path: string) => { if (files.delete(path)) removals.add(path); skipped.delete(path); };
    for (const path of new Set(paths)) {
      signal.throwIfAborted();
      if (!languageForPath(path)) {
        // A folder that appeared may hold source files nobody has been told about; one that went
        // takes its files with it. A file of another kind is none of the index's business.
        let isDirectory: boolean | undefined;
        try { isDirectory = ws.io.detailsSync(ws.resolve(path)).isDirectory(); } catch { /* It is gone. */ }
        if (isDirectory) return this.reconcile(false, signal);
        if (isDirectory === undefined) for (const known of [...files.keys(), ...skipped.keys()]) if (known.startsWith(path + '/')) forget(known);
        continue;
      }
      const outcome = await this.indexFile(path, files.get(path), policy, false, signal);
      if (outcome.kind === 'gone') forget(path);
      else if (outcome.kind === 'skipped') { forget(path); skipped.set(path, outcome.problem); }
      else { skipped.delete(path); if (outcome.kind === 'indexed') { files.set(path, outcome.file); upserts.push(outcome.file); } }
    }
    signal.throwIfAborted();
    if (!this.deps.enabled()) throw new Error('Code indexing disabled');
    // A file that came back after being forgotten in the same pass is an upsert, not a removal.
    for (const file of upserts) removals.delete(file.path);
    if (upserts.length || removals.size) this.store!.update(upserts, [...removals]);
    this.publish([...files.values()].sort((a, b) => a.path.localeCompare(b.path)), skipped, false);
  }

  /** Make a finished pass the state of the index. `full` also marks the time of the last complete walk. */
  private publish(files: IndexedFile[], skipped: Map<string, IndexProblem>, full: boolean): void {
    this.snapshot = files;
    this.byPath = new Map(files.map(file => [file.path, file]));
    this.skippedProblems = skipped;
    if (full) this.fullCheckedAt = this.now();
    const recorded = files.filter(file => file.problem);
    const failed = recorded.filter(file => file.problem!.reason === 'parse-failed');
    const problems = [...skipped.values(), ...recorded.map(file => ({ path: file.path, ...file.problem! }))].sort((a, b) => a.path.localeCompare(b.path));
    this.statusValue = {
      ...this.statusValue, state: 'ready', error: undefined, updatedAt: new Date().toISOString(),
      files: files.length - recorded.length, symbols: files.reduce((sum, file) => sum + file.symbols.length, 0),
      skipped: problems.length - failed.length, failed: failed.length, problems: problems.slice(0, MAX_REPORTED_PROBLEMS),
    };
  }

  async search(query: string, limit = 30): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    if (!this.deps.enabled()) return [];
    if (!query.trim()) return [];
    let results = rankSymbols(this.snapshot ?? [], query, limit);
    if (!results.length) {
      // Nothing found may mean a file nobody was told about: one full look settles it.
      await this.refresh();
      return rankSymbols(this.snapshot ?? [], query, limit);
    }
    const stale = this.staleFiles(results.map(symbol => symbol.path));
    if (stale.length) {
      await this.refreshPaths(stale);
      results = rankSymbols(this.snapshot ?? [], query, limit);
    }
    return results;
  }

  private async ensureReady(): Promise<void> {
    const interval = this.watcher ? FULL_CHECK_WITH_WATCHER_MS : FULL_CHECK_WITHOUT_WATCHER_MS;
    // Without OS watching every query reconciles. A periodic full check also bounds missed events.
    if (this.run) await this.run.promise;
    else if (!this.snapshot || this.needFull || !this.watcher || this.now() - this.fullCheckedAt > interval) await this.refresh();
    if (this.needFull || this.pending.size) await this.flush();
  }

  /** The paths among these whose file is not what the index read. */
  private staleFiles(paths: readonly string[]): string[] {
    const policy = new CodeIndexPolicy(this.deps.workspace);
    return [...new Set(paths)].filter(path => !this.isCurrent(this.byPath.get(path), policy));
  }

  /** Whether the file on disk is the one the index read. A stat that proves it spares the read. */
  private isCurrent(file: IndexedFile | undefined, policy: CodeIndexPolicy): boolean {
    if (!file || !policy.allows(file.path)) return false;
    const ws = this.deps.workspace;
    try { if (statUnchanged(file, ws.io.detailsSync(ws.resolve(file.path)))) return true; }
    catch { return false; }
    return this.readCurrent(file, policy) !== undefined;
  }

  /** The file's source if it is exactly what the index read, otherwise undefined. */
  private readCurrent(file: IndexedFile, policy: CodeIndexPolicy): string | undefined {
    if (!policy.allows(file.path)) return undefined;
    const source = this.deps.workspace.readFile(file.path);
    return !source.startsWith('[ERROR]') && sourceHash(source) === file.hash ? source : undefined;
  }

  async outline(path: string): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    const ws = this.deps.workspace;
    const clean = normalizeChangedPath(ws.path.normalize(path));
    if (ws.path.isAbsolute(clean) || clean === '..' || clean.startsWith('../')) return [];
    if (!this.isCurrent(this.byPath.get(clean), new CodeIndexPolicy(ws))) await this.refreshPaths([clean]);
    return this.deps.enabled() ? this.byPath.get(clean)?.symbols ?? [] : [];
  }

  /** An outdated id fails explicitly: shifted offsets must never retrieve a different function. */
  async source(id: string): Promise<{ symbol: CodeSymbol; source: string; hash: string }> {
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled. Use read_file.');
    await this.ensureReady();
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled.');
    const policy = new CodeIndexPolicy(this.deps.workspace);
    for (const file of this.snapshot ?? []) {
      const symbol = file.symbols.find(item => item.id === id);
      if (!symbol) continue;
      const source = this.readCurrent(file, policy);
      if (source === undefined) throw new Error('Source changed. Search again before reading this symbol.');
      return { symbol, source: source.slice(symbol.start, symbol.end), hash: file.hash };
    }
    throw new Error('Symbol no longer exists. Search again.');
  }

  /** Bounded, source-attributed context. Related types are lexical hints, not resolved references. */
  async context(id: string, maxTokens: number): Promise<string> {
    const anchor = await this.source(id);
    const files = this.snapshot!;
    const file = files.find(file => file.path === anchor.symbol.path)!;
    const names = new Set(anchor.symbol.signature.match(/\b[A-Z][A-Za-z0-9_]*\b/g) ?? []);
    const snippets = [anchor];
    const stem = this.deps.workspace.path.basename(file.path).replace(/\.[^.]+$/, '');
    const testCandidates = files.filter(candidate => {
      const name = this.deps.workspace.path.basename(candidate.path);
      return name.startsWith(stem + '.test.') || name.startsWith(stem + '.spec.');
    }).slice(0, 5).map(candidate => candidate.path);
    const bundle = { anchor: id, relationBasis: 'signature names and test filenames; verify ambiguous relationships', imports: file.imports, testCandidates, snippets, omitted: 0 };
    if (estimateTokens(JSON.stringify(bundle), 'openai') > maxTokens - 16) {
      return JSON.stringify({ anchor: id, path: file.path, exceedsBudget: true, message: 'Implementation exceeds the context budget. Use source or read_file with line ranges.' });
    }
    const policy = new CodeIndexPolicy(this.deps.workspace);
    for (const candidate of files) {
      for (const symbol of candidate.symbols) {
        if (!names.has(symbol.name) || !TYPE_KINDS.includes(symbol.kind) || symbol.id === id) continue;
        const source = this.readCurrent(candidate, policy);
        if (source === undefined) { bundle.omitted++; continue; }
        const item = { symbol, source: source.slice(symbol.start, symbol.end), hash: candidate.hash };
        snippets.push(item);
        if (estimateTokens(JSON.stringify(bundle), 'openai') > maxTokens - 16) { snippets.pop(); bundle.omitted++; }
      }
    }
    return JSON.stringify(bundle);
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.stopping = this.closeResources().finally(() => { this.stopping = undefined; });
    return this.stopping;
  }

  private async closeResources(): Promise<void> {
    clearTimeout(this.idle);
    clearTimeout(this.debounce);
    this.watcher?.close();
    this.watcher = undefined;
    this.controller?.abort();
    await this.run?.promise.catch(() => undefined);
    // The parser is kept between runs so its start-up is paid once; it goes with the rest.
    this.parser.close();
    this.store?.close();
    this.store = undefined;
    this.snapshot = undefined;
    this.byPath = new Map();
    this.skippedProblems = new Map();
    this.pending.clear();
    this.needFull = false;
    this.statusValue = { ...this.statusValue, state: 'idle' };
  }
}
