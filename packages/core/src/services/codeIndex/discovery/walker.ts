import { readdir } from 'node:fs/promises';
import type { Workspace } from '../../../workspace/Workspace.js';
import { CODE_EXTENSIONS } from '../catalog/languages.js';
import type { CodeIndexPolicy } from './indexPolicy.js';

/** Async enumeration and periodic yields keep large trees from monopolizing Electron's main loop. */
export async function discoverCodeFiles(ws: Workspace, policy: CodeIndexPolicy, signal: AbortSignal): Promise<string[]> {
  const pending = ['.'];
  const result: string[] = [];
  let visited = 0;
  while (pending.length) {
    signal.throwIfAborted();
    const parent = pending.pop()!;
    let entries;
    try { entries = await readdir(ws.resolve(parent), { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      signal.throwIfAborted();
      if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isFile())) continue;
      const path = ws.path.join(parent, entry.name).replace(/\\/g, '/');
      if (!entry.isDirectory() && !CODE_EXTENSIONS.test(path)) continue;
      if (!policy.allows(path, entry.isDirectory())) continue;
      if (entry.isDirectory()) pending.push(path); else result.push(path);
      if (++visited % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
    }
  }
  return result.sort();
}
