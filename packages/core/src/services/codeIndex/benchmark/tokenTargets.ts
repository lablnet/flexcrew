import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { typescript } from './typescriptModule.js';
import { parseCode } from '../parsing/typescript/tsParser.js';

const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build']);

/** A function and a line from its end: a reply that holds the line holds the whole function. */
export interface DefinitionTarget { name: string; path: string; line: number; needle: string }
/** A file and the names it declares at the top level. */
export interface OverviewTarget { path: string; names: string[] }
/** A name and the other files that use it, from the identifiers of every parsed file. */
export interface UsesTarget { name: string; path: string; files: string[] }

export interface TokenTargets { definitions: DefinitionTarget[]; overviews: OverviewTarget[]; uses: UsesTarget[] }

/** The last line of a function body worth looking for: long enough to be distinctive, not a bare brace. */
export function needleOf(lines: readonly string[]): string | undefined {
  for (let i = lines.length - 1; i >= 0; i--) {
    const text = lines[i]!.trim();
    if (text.length >= 14 && !/^[}\])\s;,]+$/.test(text)) return text;
  }
  return undefined;
}

/**
 * Everything the token benchmark asks for, taken by parsing the sources directly: never from the
 * index, so what counts as a complete answer does not depend on it. Names are kept only when one
 * declaration in the repository has them.
 */
export function collectTokenTargets(root: string, isIgnored: (absolutePath: string) => boolean): TokenTargets {
  const functions = new Map<string, DefinitionTarget[]>();
  const overviews: OverviewTarget[] = [];
  const identifiers = new Map<string, Set<string>>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.name.startsWith('.') || SKIPPED_FOLDERS.has(entry.name) || isIgnored(full)) continue;
      if (entry.isDirectory()) { visit(full); continue; }
      if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
      const path = relative(root, full).replace(/\\/g, '/');
      const source = readFileSync(full, 'utf8');
      const lines = source.split('\n');
      const parsed = parseCode(typescript, path, source);
      identifiers.set(path, new Set(parsed.identifiers ?? []));
      const top = parsed.symbols.filter(symbol => symbol.qualifiedName === symbol.name && symbol.name !== 'default');
      if (lines.length >= 150 && top.length >= 6 && top.length <= 40) overviews.push({ path, names: top.map(symbol => symbol.name) });
      for (const symbol of top) {
        const span = symbol.endLine - symbol.line + 1;
        if (symbol.kind !== 'FunctionDeclaration' || symbol.name.length < 6 || span < 6 || span > 100) continue;
        const needle = needleOf(lines.slice(symbol.line, symbol.endLine - 1));
        if (needle) (functions.get(symbol.name) ?? functions.set(symbol.name, []).get(symbol.name)!).push({ name: symbol.name, path, line: symbol.line, needle });
      }
    }
  };
  visit(root);
  // A name declared twice (or as another kind elsewhere) has no single answer.
  const definitions = [...functions.values()].filter(list => list.length === 1).map(list => list[0]!).sort((a, b) => a.name.localeCompare(b.name));
  const uses: UsesTarget[] = [];
  for (const definition of definitions) {
    const files = [...identifiers.entries()].filter(([path, names]) => path !== definition.path && names.has(definition.name)).map(([path]) => path);
    if (files.length >= 1 && files.length <= 30) uses.push({ name: definition.name, path: definition.path, files });
  }
  return { definitions, overviews: overviews.sort((a, b) => a.path.localeCompare(b.path)), uses };
}

/** The names a token benchmark asks for, kept in a file so a run on a later version of the repository asks the same questions. */
export interface PinnedTokenTargets { definitions: string[]; overviews: string[]; uses: string[] }

/** Choose what to pin: a reproducible sample of each kind. */
export function pinTokenTargets(all: TokenTargets, pick: <T>(items: readonly T[], count: number, seed: number) => T[], sizes = { definitions: 30, overviews: 12, uses: 15 }): PinnedTokenTargets {
  return {
    definitions: pick(all.definitions, sizes.definitions, 5).map(target => target.name).sort(),
    overviews: pick(all.overviews, sizes.overviews, 6).map(target => target.path).sort(),
    uses: pick(all.uses, sizes.uses, 7).map(target => target.name).sort(),
  };
}

/**
 * The pinned names, with their answers read from the sources as they are now. A pinned name that
 * is no longer a valid target (removed, renamed, no longer unique) is returned in `missing`, never
 * dropped silently, so a run says how far it has drifted from the questions it was meant to ask.
 */
export function resolvePinnedTokenTargets(all: TokenTargets, pinned: PinnedTokenTargets): { targets: TokenTargets; missing: string[] } {
  const missing: string[] = [];
  const find = <T>(items: readonly T[], key: (item: T) => string, names: readonly string[]): T[] => names.flatMap(name => {
    const item = items.find(candidate => key(candidate) === name);
    if (!item) missing.push(name);
    return item ? [item] : [];
  });
  return {
    targets: {
      definitions: find(all.definitions, item => item.name, pinned.definitions),
      overviews: find(all.overviews, item => item.path, pinned.overviews),
      uses: find(all.uses, item => item.name, pinned.uses),
    },
    missing,
  };
}
