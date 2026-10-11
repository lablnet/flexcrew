import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { Workspace } from '../../workspace/Workspace.js';
import { CodeIndexPolicy, discoverCodeFiles } from './discovery.js';
import { ParserWorker } from './parserWorker.js';
import type { CodeIndexStatus, CodeIndexStore, CodeSymbol, IndexedFile, ParsedCode } from './types.js';
import { estimateTokens } from '../../utils/tokens.js';

export const sourceHash = (source: string): string => createHash('sha256').update(source).digest('hex');
const MAX_FILE_BYTES = 1_000_000;

export interface CodeIndexDependencies {
  workspace: Workspace;
  openStore(): CodeIndexStore;
  enabled(): boolean;
  parse?(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode>;
}

/** Local structural retrieval. Only metadata is cached; implementations always come from live source. */
export class CodeIndexService {
  private store?: CodeIndexStore;
  private run?: Promise<void>;
  private controller?: AbortController;
  private statusValue: CodeIndexStatus;
  private readonly parser = new ParserWorker();
  private watcher?: FSWatcher;
  private debounce?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private snapshot?: IndexedFile[];
  private dirty = true;
  private reconciledAt = 0;
  private stopping?: Promise<void>;

  constructor(private readonly deps: CodeIndexDependencies) {
    this.statusValue = { root: deps.workspace.root, enabled: deps.enabled(), state: 'idle', files: 0, symbols: 0, processed: 0, total: 0, skipped: 0 };
  }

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
      this.watcher = watch(this.deps.workspace.root, { recursive: true }, (_event, filename) => {
        if (filename && /(^|[/\\])(node_modules|dist|build)([/\\]|$)/.test(String(filename))) return;
        this.dirty = true;
        clearTimeout(this.debounce);
        this.debounce = setTimeout(() => void this.refresh().catch(() => undefined), 300);
        this.debounce.unref();
      });
      this.watcher.unref();
      this.watcher.on('error', () => { this.watcher?.close(); this.watcher = undefined; });
    } catch { /* Retrieval still reconciles on every request if OS watching is unavailable. */ }
  }

  /** Single-flight reconciliation also catches external edits and branch switches without trusting mtimes. */
  async refresh(force = false): Promise<void> {
    if (this.stopping) await this.stopping;
    if (!this.deps.enabled() || this.deps.workspace.remote) return;
    if (this.run) return this.run;
    this.controller = new AbortController();
    this.run = this.reconcile(force, this.controller.signal).catch(error => {
      if (!this.controller?.signal.aborted) this.statusValue = { ...this.statusValue, state: 'error', error: error instanceof Error ? error.message : String(error) };
      throw error;
    }).finally(() => { this.parser.close(); this.run = undefined; this.controller = undefined; });
    return this.run;
  }

  private async reconcile(force: boolean, signal: AbortSignal): Promise<void> {
    const ws = this.deps.workspace;
    this.statusValue = { ...this.statusValue, state: 'indexing', processed: 0, total: 0, skipped: 0, error: undefined };
    this.store ??= this.deps.openStore();
    this.dirty = false;
    const previous = new Map(this.store.files().map(file => [file.path, file]));
    const policy = new CodeIndexPolicy(ws);
    const candidates = await discoverCodeFiles(ws, policy, signal);
    this.statusValue = { ...this.statusValue, state: 'indexing', processed: 0, total: candidates.length, skipped: 0, error: undefined };
    const next: IndexedFile[] = [];
    let changed = force || candidates.length !== previous.size;
    for (const path of candidates) {
      signal.throwIfAborted();
      if (!this.deps.enabled()) throw new Error('Code indexing disabled');
      const absolute = ws.resolve(path);
      try {
        if (!policy.allows(path) || ws.io.detailsSync(absolute).size > MAX_FILE_BYTES) { this.statusValue.skipped++; continue; }
      } catch { this.statusValue.skipped++; continue; }
      const source = ws.readFile(path);
      if (source.startsWith('[ERROR]') || source.includes('\0')) { this.statusValue.skipped++; continue; }
      const hash = sourceHash(source);
      const old = previous.get(path);
      if (!force && old?.hash === hash) next.push(old);
      else {
        const parsed = await (this.deps.parse ?? this.parser.parse.bind(this.parser))(path, source, signal);
        next.push({ path, hash, imports: parsed.imports, symbols: parsed.symbols.map(symbol => ({ ...symbol, id: sourceHash(`${symbol.id}:${hash}`).slice(0, 24) })) });
        changed = true;
      }
      this.statusValue.processed++;
      // Yield even on unchanged files so a large reconciliation can be cancelled.
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    signal.throwIfAborted();
    if (!this.deps.enabled()) throw new Error('Code indexing disabled');
    if (changed || next.length !== previous.size) this.store.replace(next);
    this.snapshot = next;
    this.reconciledAt = Date.now();
    this.statusValue = { ...this.statusValue, state: 'ready', files: next.length, symbols: next.reduce((sum, file) => sum + file.symbols.length, 0), updatedAt: new Date().toISOString() };
  }

  async search(query: string, limit = 30): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    if (!this.deps.enabled()) return [];
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    let results = this.rank(query, terms, limit);
    if (!results.length || results.some(symbol => !this.isCurrent(symbol.path))) {
      await this.refresh();
      results = this.rank(query, terms, limit);
    }
    return results;
  }

  private rank(query: string, terms: string[], limit: number): CodeSymbol[] {
    return (this.snapshot ?? []).flatMap(file => file.symbols).map(symbol => {
      const name = symbol.name.toLowerCase();
      const text = `${symbol.qualifiedName} ${symbol.signature} ${symbol.path}`.toLowerCase();
      const score = (name === query.toLowerCase() ? 100 : 0) + terms.reduce((sum, term) => sum + (name.includes(term) ? 10 : text.includes(term) ? 1 : 0), 0);
      return { symbol, score };
    }).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score || a.symbol.id.localeCompare(b.symbol.id)).slice(0, Math.max(1, Math.min(100, limit))).map(hit => hit.symbol);
  }

  private async ensureReady(): Promise<void> {
    // Without OS watching every query reconciles. A periodic full check also bounds missed events.
    if (this.run) await this.run;
    else if (!this.snapshot || this.dirty || !this.watcher || Date.now() - this.reconciledAt > 5000) await this.refresh();
  }

  private isCurrent(path: string): boolean {
    const file = this.snapshot?.find(file => file.path === path);
    if (!file) return false;
    const ws = this.deps.workspace;
    if (!new CodeIndexPolicy(ws).allows(path)) return false;
    const source = ws.readFile(path);
    return !source.startsWith('[ERROR]') && sourceHash(source) === file.hash;
  }

  async outline(path: string): Promise<CodeSymbol[]> {
    if (!this.deps.enabled()) return [];
    await this.ensureReady();
    if (!this.isCurrent(path)) await this.refresh();
    return this.deps.enabled() ? this.snapshot?.find(file => file.path === path)?.symbols ?? [] : [];
  }

  /** An outdated id fails explicitly: shifted offsets must never retrieve a different function. */
  async source(id: string): Promise<{ symbol: CodeSymbol; source: string; hash: string }> {
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled. Use read_file.');
    await this.ensureReady();
    if (!this.deps.enabled()) throw new Error('Code indexing is disabled.');
    for (const file of this.snapshot ?? []) {
      const symbol = file.symbols.find(item => item.id === id);
      if (!symbol) continue;
      const source = this.deps.workspace.readFile(file.path);
      if (source.startsWith('[ERROR]') || !this.isCurrent(file.path) || sourceHash(source) !== file.hash) throw new Error('Source changed. Search again before reading this symbol.');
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
    for (const candidate of files) {
      for (const symbol of candidate.symbols) {
        if (!names.has(symbol.name) || !['ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration'].includes(symbol.kind) || symbol.id === id) continue;
        const source = this.deps.workspace.readFile(candidate.path);
        if (source.startsWith('[ERROR]') || !this.isCurrent(candidate.path) || sourceHash(source) !== candidate.hash) { bundle.omitted++; continue; }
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
    await this.run?.catch(() => undefined);
    this.store?.close();
    this.store = undefined;
    this.snapshot = undefined;
    this.dirty = true;
    this.statusValue = { ...this.statusValue, state: 'idle' };
  }
}
