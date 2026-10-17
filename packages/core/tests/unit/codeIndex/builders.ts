import { languageForPath } from '../../../src/services/codeIndex/catalog/languages.js';
import type { CodeSymbol, IndexedFile } from '../../../src/services/codeIndex/types.js';

/** A stored symbol with sensible defaults; give only what a test is about. */
export function sym(path: string, name: string, extra: Partial<CodeSymbol> = {}): CodeSymbol {
  const qualifiedName = extra.qualifiedName ?? name;
  const kind = extra.kind ?? 'FunctionDeclaration';
  return {
    id: `${path}:${qualifiedName}:${kind}`, path, name, qualifiedName, kind, category: 'function',
    language: languageForPath(path)?.id ?? 'typescript', parser: 'typescript', signature: `function ${name}()`,
    start: 0, end: 10, line: 1, endLine: 1, exported: true, depth: 0, ...extra,
  };
}

/** A stored file holding these symbols. */
export function stored(path: string, symbols: CodeSymbol[], extra: Partial<IndexedFile> = {}): IndexedFile {
  return { path, hash: `hash-${path}`, size: 100, mtimeMs: 1_000, indexedAt: 10_000, symbols, imports: [], ...extra };
}
