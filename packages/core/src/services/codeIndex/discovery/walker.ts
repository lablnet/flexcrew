import { readdir } from 'node:fs/promises';
import type { Workspace } from '../../../workspace/Workspace.js';
import { CODE_EXTENSIONS } from '../catalog/languages.js';
import type { CodeIndexPolicy } from './indexPolicy.js';

const MAX_DISCOVERED_FILES = 100_000;
const MAX_DIRECTORY_DEPTH = 64;

/** Async enumeration and periodic yields keep large trees from monopolizing Electron's main loop. */
export async function discoverCodeFiles(ws: Workspace, policy: CodeIndexPolicy, signal: AbortSignal): Promise<string[]> {
  const pending: Array<{ path: string; depth: number }> = [{ path: '.', depth: 0 }];
  const result: string[] = [];
  let visited = 0;
  while (pending.length && result.length < MAX_DISCOVERED_FILES) {
    signal.throwIfAborted();
    const { path: parent, depth } = pending.pop()!;
    let entries;
    try { entries = await readdir(ws.resolve(parent), { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      signal.throwIfAborted();
      if (result.length >= MAX_DISCOVERED_FILES) break;
      if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isFile())) continue;
      const path = ws.path.join(parent, entry.name).replace(/\\/g, '/');
      if (!entry.isDirectory() && !CODE_EXTENSIONS.test(path)) continue;
      if (!policy.allows(path, entry.isDirectory())) continue;
      if (entry.isDirectory()) {
        if (depth < MAX_DIRECTORY_DEPTH) pending.push({ path, depth: depth + 1 });
      } else {
        result.push(path);
      }
      if (++visited % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
    }
  }
  return result.sort();
}
