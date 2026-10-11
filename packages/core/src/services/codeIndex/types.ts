/** Source offsets are UTF-16 offsets, matching TypeScript and String.slice, never byte offsets. */
export interface CodeSymbol {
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
  symbols: CodeSymbol[];
  imports: string[];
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
 * What the index remembers about one file. `size`, `mtimeMs` and `indexedAt` (when its content
 * was read) let a later check skip reading a file whose stat has not changed. A file that could
 * not be parsed or is binary is kept with no symbols and a `problem`, so it is not read and
 * parsed again until its content changes.
 */
export interface IndexedFile extends ParsedCode {
  path: string;
  hash: string;
  size: number;
  mtimeMs: number;
  indexedAt: number;
  problem?: Pick<IndexProblem, 'reason' | 'detail'>;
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
  updatedAt?: string;
  error?: string;
}

export interface CodeIndexStore {
  files(): IndexedFile[];
  /** Make the store hold exactly these files. */
  replace(files: IndexedFile[]): void;
  /** Add or change some files and forget others, in one transaction. */
  update(upserts: IndexedFile[], removals: string[]): void;
  close(): void;
}

export type CodeIndexAction = 'status' | 'enable' | 'disable' | 'rebuild' | 'delete';
