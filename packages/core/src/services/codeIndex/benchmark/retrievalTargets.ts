import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { parseCode } from '../parsing/typescript/tsParser.js';
import { squash } from '../search/terms.js';
import { seeded } from './projectGenerator.js';
import type { RetrievalTarget } from './retrievalRun.js';

const KINDS = new Set(['FunctionDeclaration', 'ClassDeclaration', 'InterfaceDeclaration', 'TypeAliasDeclaration', 'EnumDeclaration']);
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build']);

/** Name -> the files that declare it at the top level, read straight from the compiler's tree, never from the index. */
export function collectDeclarations(root: string, isIgnored: (absolutePath: string) => boolean): Map<string, Set<string>> {
  const declarations = new Map<string, Set<string>>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.name.startsWith('.') || SKIPPED_FOLDERS.has(entry.name) || isIgnored(full)) continue;
      if (entry.isDirectory()) { visit(full); continue; }
      if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
      const path = relative(root, full).replace(/\\/g, '/');
      for (const symbol of parseCode(ts, path, readFileSync(full, 'utf8')).symbols) {
        if (symbol.qualifiedName !== symbol.name || !KINDS.has(symbol.kind) || symbol.name.length < 6 || symbol.name === 'default') continue;
        (declarations.get(symbol.name) ?? declarations.set(symbol.name, new Set()).get(symbol.name)!).add(path);
      }
    }
  };
  visit(root);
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

/** A reproducible sample of `count` items. */
export function sample<T>(items: readonly T[], count: number, seed: number): T[] {
  const random = seeded(seed);
  return [...items].sort(() => random() - 0.5).slice(0, count);
}
