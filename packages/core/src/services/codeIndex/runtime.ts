import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome, getProjectSlug } from '../../paths/flexcrewPaths.js';
import type { Workspace } from '../../workspace/Workspace.js';
import { isSqliteAvailable } from '../../db/sqliteDatabase.js';
import { CodeIndexService } from './indexing/CodeIndexService.js';
import { MemoryCodeIndexStore } from './store/memoryStore.js';
import { SqliteCodeIndexStore } from './store/sqliteStore.js';
import { SYMBOL_CATEGORIES, type SymbolCategory } from './catalog/symbolKinds.js';
import { INDEX_LANGUAGES } from './catalog/languages.js';
import type { CodeIndexAction, CodeIndexStatus, CodeSymbol, SymbolFilters, SymbolHit, SymbolPage } from './types.js';
import { writePrivateFile } from '../workspace/jsonFileStore.js';
import { getFlexCrewEnv } from '../../config/env.js';

// Hosts that bundle core name their built parse worker here, the one module they import for wiring.
export { configureCodeIndexParseWorker } from './parsing/workerFile.js';
export { referencesForAgent } from './indexing/queryHelpers.js';

const services = new WeakMap<Workspace, CodeIndexService>();
const active = new Map<string, Set<WeakRef<CodeIndexService>>>();

export function parseCodeIndexAction(value: unknown): CodeIndexAction {
  switch (value) {
    case 'status': case 'enable': case 'disable': case 'rebuild': case 'delete': return value;
    default: throw new Error('Unknown code indexing action.');
  }
}

function directory(ws: Workspace): string {
  return path.join(getFlexCrewHome(), 'projects', getProjectSlug(ws.canonicalPath(ws.root)), 'code-index');
}

export function codeIndexGloballyEnabled(): boolean {
  return getFlexCrewEnv('CODE_INDEX_ENABLED') === 'true';
}

function projectEnabled(ws: Workspace): boolean {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(directory(ws), 'settings.json'), 'utf8'));
    return value.enabled === true;
  } catch (error) {
    // New projects follow the global choice; corrupt overrides fail closed.
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

/** Global off is a hard gate: project overrides can never bring indexing back. */
export function codeIndexEnabled(ws: Workspace): boolean {
  return !ws.remote && codeIndexGloballyEnabled() && projectEnabled(ws);
}

/** Apply a saved global change to every live index, including background chats. */
export async function syncCodeIndexSettings(): Promise<void> {
  for (const [key, entries] of active) {
    for (const ref of entries) {
      const service = ref.deref();
      if (!service) { entries.delete(ref); continue; }
      if (!service.status().enabled) await service.stop();
      else { service.watch(); void service.refresh().catch(() => undefined); }
      // A setting changed what the status says even if the index did not.
      service.announce();
    }
    if (!entries.size) active.delete(key);
  }
}

/** Stop every live index (on app quit), releasing file watchers, SQLite handles and parse workers. */
export async function shutdownCodeIndexes(): Promise<void> {
  const stops: Promise<void>[] = [];
  for (const [key, entries] of active) {
    for (const ref of entries) {
      const service = ref.deref();
      if (!service) { entries.delete(ref); continue; }
      stops.push(service.stop().catch(() => undefined));
    }
    if (!entries.size) active.delete(key);
  }
  await Promise.all(stops);
}

/** What the index's cache takes on disk: the database and its journal files. Zero when there is none. */
function diskBytes(ws: Workspace): number {
  let total = 0;
  for (const suffix of ['', '-wal', '-shm']) {
    try { total += fs.statSync(path.join(directory(ws), 'index.sqlite' + suffix)).size; } catch { /* Not there. */ }
  }
  return total;
}

/** The status as the user sees it: the service's, plus the settings that gate it and what it takes on disk. Reading it keeps nothing running. */
function statusFor(ws: Workspace): CodeIndexStatus {
  return { ...serviceOf(ws).status(), globalEnabled: codeIndexGloballyEnabled(), projectEnabled: !ws.remote && projectEnabled(ws), diskBytes: diskBytes(ws) };
}

/** Read-only status accessor that never starts a file watcher or background worker. */
export function codeIndexStatusFor(ws: Workspace): CodeIndexStatus {
  return serviceOf(ws).status();
}

/** The index of a workspace, created and registered on first use. Does not start watching. */
function serviceOf(ws: Workspace): CodeIndexService {
  let service = services.get(ws);
  if (!service) {
    service = new CodeIndexService({
      workspace: ws,
      enabled: () => codeIndexEnabled(ws),
      openStore: () => (isSqliteAvailable() ? new SqliteCodeIndexStore(path.join(directory(ws), 'index.sqlite')) : new MemoryCodeIndexStore()),
    });
    services.set(ws, service);
    if (ws.remote) return service;
    const key = directory(ws);
    const entries = active.get(key) ?? new Set<WeakRef<CodeIndexService>>();
    for (const ref of entries) if (!ref.deref()) entries.delete(ref);
    entries.add(new WeakRef(service));
    active.set(key, entries);
  }
  return service;
}

/** The index of a workspace, kept watching: what tools and the agent use. */
export function codeIndexFor(ws: Workspace): CodeIndexService {
  const service = serviceOf(ws);
  service.watch();
  return service;
}

/** Host-only controls. Agents may read status but cannot enable indexing or delete its cache. */
export async function controlCodeIndex(ws: Workspace, action: CodeIndexAction): Promise<CodeIndexStatus> {
  if (ws.remote) return statusFor(ws);
  const dir = directory(ws);
  if (action === 'enable' || action === 'disable' || action === 'delete') {
    writePrivateFile(path.join(dir, 'settings.json'), JSON.stringify({ enabled: action === 'enable' }));
  }
  if (action === 'disable' || action === 'delete' || action === 'rebuild') {
    for (const ref of active.get(dir) ?? []) await ref.deref()?.stop();
    if (action === 'delete' || action === 'rebuild') {
      for (const suffix of ['', '-wal', '-shm']) fs.rmSync(path.join(dir, 'index.sqlite' + suffix), { force: true });
    }
  }
  const service = codeIndexFor(ws);
  if (action === 'enable' || action === 'rebuild' || (action === 'status' && service.status().state === 'idle')) void service.refresh(action === 'rebuild').catch(() => undefined);
  // Anyone watching this project hears of the change, not only the one who asked.
  if (action !== 'status') {
    for (const ref of active.get(dir) ?? []) ref.deref()?.announce();
  }
  return statusFor(ws);
}

const SEARCH_LIMIT = 50;
const DEFAULT_SEARCH_LIMIT = 20;
/** The furthest a window may page into a listing. */
const MAX_OFFSET = 1_000_000;

/**
 * A symbol search as the window may ask for it: checked field by field, because the window is not
 * trusted. A wrong type is an error; a field out of range is brought into range.
 */
export function parseCodeIndexSearch(value: unknown): { query: string; limit: number; offset: number; filters: SymbolFilters } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid symbol search.');
  const request = value as Record<string, unknown>;
  const text = (field: unknown, max: number): string | undefined => {
    if (field === undefined) return undefined;
    if (typeof field !== 'string' || field.length > max || field.includes('\0')) throw new Error('Invalid symbol search.');
    return field;
  };
  const list = <T extends string>(field: unknown, allowed: readonly T[], max: number): T[] | undefined => {
    if (field === undefined) return undefined;
    if (!Array.isArray(field) || field.length > max || field.some(item => typeof item !== 'string' || !allowed.includes(item as T))) throw new Error('Invalid symbol search.');
    return field as T[];
  };
  const limit = request.limit === undefined ? DEFAULT_SEARCH_LIMIT : typeof request.limit === 'number' && Number.isFinite(request.limit) ? Math.max(1, Math.min(SEARCH_LIMIT, Math.floor(request.limit))) : NaN;
  const offset = request.offset === undefined ? 0 : typeof request.offset === 'number' && Number.isFinite(request.offset) ? Math.max(0, Math.min(MAX_OFFSET, Math.floor(request.offset))) : NaN;
  if (Number.isNaN(limit) || Number.isNaN(offset) || (request.exportedOnly !== undefined && typeof request.exportedOnly !== 'boolean')) throw new Error('Invalid symbol search.');
  return {
    query: (text(request.query, 200) ?? '').trim(), limit, offset,
    filters: {
      categories: list<SymbolCategory>(request.categories, SYMBOL_CATEGORIES, SYMBOL_CATEGORIES.length),
      languages: list(request.languages, INDEX_LANGUAGES.map(language => language.id), INDEX_LANGUAGES.length),
      pathPrefix: text(request.pathPrefix, 500) || undefined,
      exportedOnly: request.exportedOnly === true ? true : undefined,
    },
  };
}

const toHit = (symbol: CodeSymbol): SymbolHit => ({
  id: symbol.id, name: symbol.qualifiedName, kind: symbol.category, language: symbol.language, path: symbol.path,
  line: symbol.line, endLine: symbol.endLine, signature: symbol.signature.slice(0, 200), exported: symbol.exported,
});

/** Search the project's symbols for a person to look through. Empty when indexing is off or the query has no words. */
export async function searchCodeIndex(ws: Workspace, request: unknown): Promise<SymbolHit[]> {
  const { query, limit, filters } = parseCodeIndexSearch(request);
  if (!query || !codeIndexEnabled(ws)) return [];
  return (await codeIndexFor(ws).search(query, limit, filters)).map(toHit);
}

/** One page of every symbol that passes the filters, in file order: what the pane shows before anything is typed. */
export async function browseCodeIndex(ws: Workspace, request: unknown): Promise<SymbolPage> {
  const { limit, offset, filters } = parseCodeIndexSearch(request);
  if (!codeIndexEnabled(ws)) return { hits: [], total: 0 };
  const page = await codeIndexFor(ws).browse(offset, limit, filters);
  return { hits: page.symbols.map(toHit), total: page.total };
}

/** How often a watched index is told it is still wanted, so its idle timer never stops it while someone is looking. */
const KEEP_ALIVE_MS = 30_000;

/**
 * Follow a project's index: `listener` gets the status whenever it changes (indexing progress, a
 * finished pass, a setting). Returns the status now and a function that stops following. While
 * followed the index is kept running, so what is shown is what is true.
 */
export async function watchCodeIndex(ws: Workspace, listener: (status: CodeIndexStatus) => void): Promise<{ status: CodeIndexStatus; unsubscribe: () => void }> {
  const service = serviceOf(ws);
  const unsubscribe = service.onStatus(() => listener(statusFor(ws)));
  const keepAlive = setInterval(() => service.watch(), KEEP_ALIVE_MS);
  keepAlive.unref();
  const cleanup = () => { clearInterval(keepAlive); unsubscribe(); };
  try {
    const status = await controlCodeIndex(ws, 'status');
    return { status, unsubscribe: cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
