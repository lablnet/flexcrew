import type { SymbolCategory } from './catalog/symbolKinds.js';

/**
 * A declaration as a parser reports it. Source offsets are UTF-16 offsets, matching TypeScript
 * and String.slice, never byte offsets. The `id` is the parser's own and is replaced by a stable
 * one before the symbol is stored.
 */
export interface RawSymbol {
  language?: string;
  /** The parser that actually read the file, which can be the structural fallback. */
  parser?: 'typescript' | 'tree-sitter' | 'structural';
  id: string;
  path: string;
  name: string;
  qualifiedName: string;
  kind: string;
  signature: string;
  start: number;
  end: number;
  line: number;
  endLine: number;
}

export interface ParsedCode {
  symbols: RawSymbol[];
  /** What the file imports, as written: a module specifier, or the import statement's text. */
  imports: string[];
  /** The distinct names the file uses (see `parsing/identifiers.ts`). Absent for a parser that does not report them. */
  identifiers?: string[];
}

/** A symbol as the index stores and returns it. */
export interface CodeSymbol extends RawSymbol {
  language: string;
  parser: 'typescript' | 'tree-sitter' | 'structural';
  /**
   * Names the same declaration across edits: it depends on the file, the kind and the qualified
   * name, never on offsets or content, so a body edit keeps the id and a rename ends it.
   */
  id: string;
  /** The kind, grouped the same way for every language. */
  category: SymbolCategory;
  /** Whether it is likely part of the file's public surface. A heuristic per language, used to rank. */
  exported: boolean;
  /** How many declarations contain it: 0 for a top-level one. */
  depth: number;
}

/** Why a file is not searchable. `too-large` and `unreadable` files are not stored; the others are. */
export type ProblemReason = 'too-large' | 'binary' | 'unreadable' | 'parse-failed';

export interface IndexProblem {
  path: string;
  reason: ProblemReason;
  /** The parser's message for a `parse-failed` file. */
  detail?: string;
}

/**
 * What the index remembers about a file besides its symbols. `size`, `mtimeMs` and `indexedAt`
 * (when its content was read) let a later check skip reading a file whose stat has not changed.
 * A file that could not be parsed or is binary is kept with no symbols and a `problem`, so it is
 * not read and parsed again until its content changes.
 */
export interface FileStamp {
  path: string;
  hash: string;
  size: number;
  mtimeMs: number;
  indexedAt: number;
  problem?: Pick<IndexProblem, 'reason' | 'detail'>;
}

/** A file with everything found in it, as it is written to the store. */
export interface IndexedFile extends FileStamp {
  symbols: CodeSymbol[];
  imports: string[];
  /** The distinct names the file uses, so a search can ask which files mention a name. */
  identifiers?: string[];
}

/** How much of a language the index holds, and how well it could read it. */
export interface LanguageCoverage {
  id: string;
  name: string;
  files: number;
  symbols: number;
  /** The parser that read most of its symbols: `structural` is the simpler built-in one and may miss declarations. */
  parser: 'typescript' | 'tree-sitter' | 'structural';
}

/** What the window may ask a symbol search for. The host checks every field (`parseCodeIndexSearch`). */
export interface SymbolSearchInput {
  query: string;
  limit?: number;
  categories?: SymbolCategory[];
  languages?: string[];
  pathPrefix?: string;
  exportedOnly?: boolean;
  /** Symbols to skip when listing page by page (an empty query lists instead of searching). */
  offset?: number;
}

/** One page of the symbols a person can look through, and how many there are in all. */
export interface SymbolPage {
  hits: SymbolHit[];
  total: number;
}

/** A symbol as a person looks at it in a list: what it is and where, without offsets or ranking data. */
export interface SymbolHit {
  id: string;
  /** The qualified name, for example `Queue.push`. */
  name: string;
  kind: SymbolCategory;
  language: string;
  path: string;
  line: number;
  endLine: number;
  signature: string;
  exported: boolean;
}

export interface CodeIndexStatus {
  globalEnabled?: boolean;
  projectEnabled?: boolean;
  root: string;
  enabled: boolean;
  state: 'disabled' | 'idle' | 'indexing' | 'ready' | 'error' | 'unsupported';
  files: number;
  symbols: number;
  processed: number;
  total: number;
  /** Files left out because they are too large, binary or unreadable. */
  skipped: number;
  /** Files whose parser failed; they stay in the index with no symbols. */
  failed: number;
  /** The first of the skipped and failed files with the reason, for the project pane. */
  problems: IndexProblem[];
  /** Files and symbols per language, most files first. */
  languages: LanguageCoverage[];
  /** Size of the index's cache on disk. Added by the host that owns the files, not by the service. */
  diskBytes?: number;
  updatedAt?: string;
  error?: string;
}

/** Limits on what a search returns. Every set given must match: a symbol is in all of them. */
export interface SymbolFilters {
  categories?: readonly SymbolCategory[];
  languages?: readonly string[];
  /** A folder or file path relative to the project root. */
  pathPrefix?: string;
  exportedOnly?: boolean;
}

/**
 * Which symbols to fetch for ranking. `terms` are lower-case letters and digits only (see
 * `search/terms.ts`). A term matches a symbol that holds it inside its name, its qualified name
 * or its path. `all` needs every term, `any` needs one.
 */
export interface SymbolQuery extends SymbolFilters {
  terms: readonly string[];
  mode: 'all' | 'any';
  /** The most symbols to return: a pre-ranked cut, finished by the ranker. */
  limit: number;
}

/** A change to the store, applied as one transaction. */
export interface StoreChanges {
  /** New or changed files, with their symbols; any symbols the store held for them are replaced. */
  upserts: IndexedFile[];
  /** Files whose content is unchanged and only their stamp moved. */
  restamps: FileStamp[];
  /** Files to forget, with their symbols. */
  removals: string[];
}

/**
 * Where the index keeps what it found. Everything a search, a read or a refresh needs is a query
 * here, so a project's symbols never have to be held in memory all at once.
 */
export interface CodeIndexStore {
  /** Every file the store knows, without its symbols. */
  stamps(): FileStamp[];
  /** The imports of one file. */
  importsOf(path: string): string[] | undefined;
  /** What every file that imports anything imports, as written. */
  allImports(): Array<{ path: string; imports: string[] }>;
  /**
   * The files that use a name: the whole identifier, whatever its case, at most `limit`, in path
   * order. Undefined when this store has no word index, and the caller does without.
   */
  filesWithWord(word: string, limit: number): string[] | undefined;
  update(changes: StoreChanges): void;
  /** Candidates for a query, best first by a cheap order: exact name, name prefix, shorter name. */
  search(query: SymbolQuery): CodeSymbol[];
  /** A page of the symbols that pass the filters, in path then source order, and how many pass in all. */
  list(filters: SymbolFilters, offset: number, limit: number): { symbols: CodeSymbol[]; total: number };
  symbolById(id: string): CodeSymbol | undefined;
  /** The symbols of a file, in source order. */
  symbolsOf(path: string): CodeSymbol[];
  /** Type-like symbols (classes, interfaces, enums, type aliases) with one of these names. */
  typesNamed(names: readonly string[], limit?: number): CodeSymbol[];
  /** Test files that sit beside a source file called `stem` (`stem.test.*`, `stem.spec.*`), at most `limit`. */
  testFilesFor(stem: string, limit: number): string[];
  symbolCount(): number;
  /** Symbols per language and parser, for the coverage shown to the user. */
  languageStats(): Array<{ language: string; parser: CodeSymbol['parser']; symbols: number }>;
  close(): void;
}

export type CodeIndexAction = 'status' | 'enable' | 'disable' | 'rebuild' | 'delete';
