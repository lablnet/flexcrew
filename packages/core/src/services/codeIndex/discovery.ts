import { readdir } from 'node:fs/promises';
import { Workspace } from '../../workspace/Workspace.js';
import { CODE_EXTENSIONS } from './parser.js';
import { minimatch } from 'minimatch';

/** Ordered gitignore rules, including rooted paths and ignored ancestor directories. */
function ignoredByRules(relative: string, isDirectory: boolean, lines: string[]): boolean {
  let ignored = false;
  for (const line of lines) {
    let pattern = line.replace(/\r$/, '').replace(/(?<!\\) +$/, '');
    if (!pattern || pattern.startsWith('#')) continue;
    const negate = pattern.startsWith('!');
    if (negate) pattern = pattern.slice(1);
    const anchored = pattern.startsWith('/');
    if (anchored) pattern = pattern.slice(1);
    const directoryOnly = pattern.endsWith('/');
    if (directoryOnly) pattern = pattern.slice(0, -1);
    const parts = relative.split('/');
    for (let depth = 1; depth <= parts.length; depth++) {
      if (directoryOnly && depth === parts.length && !isDirectory) continue;
      if (minimatch(parts.slice(0, depth).join('/'), pattern, { dot: true, matchBase: !anchored && !pattern.includes('/'), nonegate: true, nocomment: true })) {
        ignored = !negate;
        break;
      }
    }
  }
  return ignored;
}

/** A fresh policy per operation observes changed ignore files without weakening workspace limits. */
export class CodeIndexPolicy {
  private readonly root: Workspace;
  private readonly nested = new Map<string, Workspace>();
  private readonly rules = new Map<string, string[]>();

  constructor(private readonly workspace: Workspace) {
    this.root = new Workspace(workspace.root, true, [...workspace.ignorePatterns]);
  }

  allows(path: string, isDirectory = false): boolean {
    const ws = this.workspace;
    if (ws.isIgnored(path) || this.root.isIgnored(path)) return false;
    const parents = ['.'];
    let parent = ws.path.dirname(path);
    while (parent !== '.') {
      parents.push(parent);
      if (ws.io.existsSync(ws.resolve(ws.path.join(parent, '.gitignore')))) {
        let policy = this.nested.get(parent);
        if (!policy) { policy = new Workspace(ws.resolve(parent), true); this.nested.set(parent, policy); }
        if (policy.isIgnored(ws.path.relative(ws.resolve(parent), ws.resolve(path)))) return false;
      }
      const next = ws.path.dirname(parent);
      if (next === parent) break;
      parent = next;
    }
    for (const base of parents) {
      let rules = this.rules.get(base);
      if (!rules) {
        const file = ws.resolve(ws.path.join(base, '.gitignore'));
        rules = ws.io.existsSync(file) ? ws.io.readFileSync(file).split('\n') : [];
        this.rules.set(base, rules);
      }
      if (ignoredByRules(ws.path.relative(ws.resolve(base), ws.resolve(path)).replace(/\\/g, '/'), isDirectory, rules)) return false;
    }
    return true;
  }
}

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
