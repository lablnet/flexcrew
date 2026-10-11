import { Minimatch } from 'minimatch';
import { Workspace } from '../../../workspace/Workspace.js';

interface CompiledRule {
  negate: boolean;
  directoryOnly: boolean;
  matcher: Minimatch;
}

/** Parse the lines of one `.gitignore` once; matching then never recompiles a pattern. */
function compileRules(lines: readonly string[]): CompiledRule[] {
  const rules: CompiledRule[] = [];
  for (const line of lines) {
    let pattern = line.replace(/\r$/, '').replace(/(?<!\\) +$/, '');
    if (!pattern || pattern.startsWith('#')) continue;
    const negate = pattern.startsWith('!');
    if (negate) pattern = pattern.slice(1);
    const anchored = pattern.startsWith('/');
    if (anchored) pattern = pattern.slice(1);
    const directoryOnly = pattern.endsWith('/');
    if (directoryOnly) pattern = pattern.slice(0, -1);
    rules.push({ negate, directoryOnly, matcher: new Minimatch(pattern, { dot: true, matchBase: !anchored && !pattern.includes('/'), nonegate: true, nocomment: true }) });
  }
  return rules;
}

/** Ordered gitignore rules, including rooted paths and ignored ancestor directories. */
function ignoredByRules(relative: string, isDirectory: boolean, rules: readonly CompiledRule[]): boolean {
  if (!rules.length) return false;
  const parts = relative.split('/');
  // Each ancestor prefix is tested, so a rule for a directory also covers everything inside it.
  const prefixes = parts.map((_, index) => parts.slice(0, index + 1).join('/'));
  let ignored = false;
  for (const rule of rules) {
    for (let depth = 1; depth <= parts.length; depth++) {
      if (rule.directoryOnly && depth === parts.length && !isDirectory) continue;
      if (rule.matcher.match(prefixes[depth - 1]!)) {
        ignored = !rule.negate;
        break;
      }
    }
  }
  return ignored;
}

/**
 * What may be indexed. A fresh policy per operation observes changed ignore files without
 * weakening workspace limits; within one policy every answer is remembered, so a path the walker
 * already checked costs nothing when it is checked again, and each `.gitignore` is read and
 * compiled once.
 */
export class CodeIndexPolicy {
  /** Undefined when the workspace already applies exactly the patterns a root workspace would. */
  private readonly root?: Workspace;
  private readonly nested = new Map<string, Workspace | null>();
  private readonly rules = new Map<string, CompiledRule[]>();
  private readonly answers = new Map<string, boolean>();

  constructor(private readonly workspace: Workspace) {
    const root = new Workspace(workspace.root, true, [...workspace.ignorePatterns]);
    const same = root.ignorePatterns.size === workspace.ignorePatterns.size && root.negatePatterns.size === workspace.negatePatterns.size
      && [...root.ignorePatterns].every(pattern => workspace.ignorePatterns.has(pattern))
      && [...root.negatePatterns].every(pattern => workspace.negatePatterns.has(pattern));
    if (!same) this.root = root;
  }

  allows(path: string, isDirectory = false): boolean {
    const key = (isDirectory ? 'd:' : 'f:') + path;
    let answer = this.answers.get(key);
    if (answer === undefined) { answer = this.decide(path, isDirectory); this.answers.set(key, answer); }
    return answer;
  }

  private decide(path: string, isDirectory: boolean): boolean {
    const ws = this.workspace;
    if (ws.isIgnored(path) || this.root?.isIgnored(path)) return false;
    const parents = ['.'];
    let parent = ws.path.dirname(path);
    while (parent !== '.') {
      parents.push(parent);
      const nested = this.nestedWorkspace(parent);
      if (nested?.isIgnored(ws.path.relative(ws.resolve(parent), ws.resolve(path)))) return false;
      const next = ws.path.dirname(parent);
      if (next === parent) break;
      parent = next;
    }
    for (const base of parents) {
      if (ignoredByRules(ws.path.relative(ws.resolve(base), ws.resolve(path)).replace(/\\/g, '/'), isDirectory, this.rulesFor(base))) return false;
    }
    return true;
  }

  /** The workspace of a directory that has its own `.gitignore`; null when it has none. */
  private nestedWorkspace(directory: string): Workspace | null {
    let nested = this.nested.get(directory);
    if (nested === undefined) {
      const ws = this.workspace;
      nested = ws.io.existsSync(ws.resolve(ws.path.join(directory, '.gitignore'))) ? new Workspace(ws.resolve(directory), true) : null;
      this.nested.set(directory, nested);
    }
    return nested;
  }

  private rulesFor(base: string): CompiledRule[] {
    let rules = this.rules.get(base);
    if (!rules) {
      const ws = this.workspace;
      const file = ws.resolve(ws.path.join(base, '.gitignore'));
      rules = compileRules(ws.io.existsSync(file) ? ws.io.readFileSync(file).split('\n') : []);
      this.rules.set(base, rules);
    }
    return rules;
  }
}
