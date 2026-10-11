import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome, getProjectSlug } from '../../paths/flexcrewPaths.js';
import type { Workspace } from '../../workspace/Workspace.js';
import { CodeIndexService } from './indexing/CodeIndexService.js';
import { SqliteCodeIndexStore } from './store/sqliteStore.js';
import type { CodeIndexAction, CodeIndexStatus } from './types.js';
import { writePrivateFile } from '../workspace/jsonFileStore.js';
import { getFlexCrewEnv } from '../../config/env.js';

// Hosts that bundle core name their built parse worker here, the one module they import for wiring.
export { configureCodeIndexParseWorker } from './parsing/workerFile.js';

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
    }
    if (!entries.size) active.delete(key);
  }
}

function statusFor(ws: Workspace): CodeIndexStatus {
  return { ...codeIndexFor(ws).status(), globalEnabled: codeIndexGloballyEnabled(), projectEnabled: !ws.remote && projectEnabled(ws) };
}

export function codeIndexFor(ws: Workspace): CodeIndexService {
  let service = services.get(ws);
  if (!service) {
    service = new CodeIndexService({ workspace: ws, enabled: () => codeIndexEnabled(ws), openStore: () => new SqliteCodeIndexStore(path.join(directory(ws), 'index.sqlite')) });
    services.set(ws, service);
    if (ws.remote) return service;
    const key = directory(ws);
    const entries = active.get(key) ?? new Set<WeakRef<CodeIndexService>>();
    for (const ref of entries) if (!ref.deref()) entries.delete(ref);
    entries.add(new WeakRef(service));
    active.set(key, entries);
  }
  service.watch();
  return service;
}

/** Host-only controls. Agents may read status but cannot enable indexing or delete its cache. */
export async function controlCodeIndex(ws: Workspace, action: CodeIndexAction): Promise<CodeIndexStatus> {
  if (ws.remote) return statusFor(ws);
  const dir = directory(ws);
  const wasEnabled = projectEnabled(ws);
  if (action === 'enable' || action === 'disable' || action === 'delete' || action === 'rebuild') {
    writePrivateFile(path.join(dir, 'settings.json'), JSON.stringify({ enabled: action === 'enable' }));
  }
  if (action === 'disable' || action === 'delete' || action === 'rebuild') {
    for (const ref of active.get(dir) ?? []) await ref.deref()?.stop();
    if (action === 'delete' || action === 'rebuild') {
      for (const suffix of ['', '-wal', '-shm']) fs.rmSync(path.join(dir, 'index.sqlite' + suffix), { force: true });
    }
  }
  if (action === 'rebuild' && wasEnabled) {
    writePrivateFile(path.join(dir, 'settings.json'), JSON.stringify({ enabled: true }));
  }
  const service = codeIndexFor(ws);
  if (action === 'enable' || action === 'rebuild' || (action === 'status' && service.status().state === 'idle')) void service.refresh(action === 'rebuild').catch(() => undefined);
  return statusFor(ws);
}
