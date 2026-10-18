import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { typescript } from './typescriptModule.js';
import { parseCode } from '../parsing/typescript/tsParser.js';
import { squash } from '../search/terms.js';
import { seeded } from './projectGenerator.js';
import type { RetrievalTarget } from './retrievalRun.js';

const KINDS = new Set(['FunctionDeclaration', 'ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration']);
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build']);

/**
 * Name -> the files that declare it, read straight from the compiler's tree, never from the index.
 * Top-level functions, classes, interfaces, types and enums are the askable names. The index also
 * lists members, variables and JavaScript files, so a file that declares the same name in any of
 * those ways counts too: otherwise a search could rightly answer with it first and be marked wrong.
 */
export function collectDeclarations(root: string, isIgnored: (absolutePath: string) => boolean): Map<string, Set<string>> {
  const declarations = new Map<string, Set<string>>();
  const elsewhere = new Map<string, Set<string>>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.name.startsWith('.') || SKIPPED_FOLDERS.has(entry.name) || isIgnored(full)) continue;
      if (entry.isDirectory()) { visit(full); continue; }
      if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
      const path = relative(root, full).replace(/\\/g, '/');
      for (const symbol of parseCode(typescript, path, readFileSync(full, 'utf8')).symbols) {
        if (symbol.name.length < 6 || symbol.name === 'default') continue;
        const askable = symbol.qualifiedName === symbol.name && KINDS.has(symbol.kind) && /\.(ts|tsx)$/.test(path);
        const into = askable ? declarations : elsewhere;
        (into.get(symbol.name) ?? into.set(symbol.name, new Set()).get(symbol.name)!).add(path);
      }
    }
  };
  visit(root);
  for (const [name, paths] of declarations) for (const path of elsewhere.get(name) ?? []) paths.add(path);
  return declarations;
}

export interface SelectedTargets {
  /** Names declared in exactly one file, whose answer is that file. */
  unique: RetrievalTarget[];
  /** Names declared in 2 to 5 files. */
  ambiguous: Array<{ name: string; paths: string[] }>;
}

/** Split declarations into askable names. A name that matches another once case and separators are ignored has no single answer and is left out. */
export function selectTargets(declarations: ReadonlyMap<string, ReadonlySet<string>>): SelectedTargets {
  const bySquash = new Map<string, number>();
  for (const name of declarations.keys()) bySquash.set(squash(name), (bySquash.get(squash(name)) ?? 0) + 1);
  const unique: RetrievalTarget[] = [];
  const ambiguous: SelectedTargets['ambiguous'] = [];
  for (const [name, paths] of [...declarations.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (bySquash.get(squash(name))! > 1) continue;
    if (paths.size === 1) unique.push({ name, path: [...paths][0]! });
    else if (paths.size <= 5) ambiguous.push({ name, paths: [...paths] });
  }
  return { unique, ambiguous };
}

/** A reproducible, uniform sample of `count` items (a Fisher-Yates shuffle with a seeded generator). */
export function sample<T>(items: readonly T[], count: number, seed: number): T[] {
  const random = seeded(seed);
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled.slice(0, count);
}
