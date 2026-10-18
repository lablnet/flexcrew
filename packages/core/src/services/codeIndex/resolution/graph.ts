import { languageForPath } from '../catalog/languages.js';
import { resolveImports, type ResolvedImport } from './imports.js';
import { PathIndex } from './pathIndex.js';

/** Who imports whom, across the whole project, resolved from the raw imports every file stores. */
export interface ImportGraph {
  /** What a file imports, resolved. */
  imports(path: string): { resolved: ResolvedImport[]; external: string[] };
  /** The files that import a file, nearest kind of match first. */
  importers(path: string): Array<{ path: string; spec: string; kind: ResolvedImport['kind'] }>;
}

export interface FileImports {
  path: string;
  imports: readonly string[];
}

/**
 * Resolve every file's imports once and index them both ways. Cheap enough to rebuild after a
 * change (a lookup or two per import), so it is derived on demand and never stored: it can never
 * disagree with the files the index holds.
 */
export function buildImportGraph(files: readonly FileImports[], paths: Iterable<string>): ImportGraph {
  const index = new PathIndex(paths);
  const forward = new Map<string, { resolved: ResolvedImport[]; external: string[] }>();
  const reverse = new Map<string, Array<{ path: string; spec: string; kind: ResolvedImport['kind'] }>>();
  for (const file of files) {
    const resolution = resolveImports(file.path, languageForPath(file.path)?.id ?? '', file.imports, index);
    forward.set(file.path, resolution);
    for (const target of resolution.resolved) (reverse.get(target.path) ?? reverse.set(target.path, []).get(target.path)!).push({ path: file.path, spec: target.spec, kind: target.kind });
  }
  for (const importers of reverse.values()) importers.sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === 'relative' ? -1 : 1));
  return {
    imports: path => forward.get(path) ?? { resolved: [], external: [] },
    importers: path => reverse.get(path) ?? [],
  };
}
