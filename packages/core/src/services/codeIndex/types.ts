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

export interface IndexedFile extends ParsedCode {
  path: string;
  hash: string;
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
  skipped: number;
  updatedAt?: string;
  error?: string;
}

export interface CodeIndexStore {
  files(): IndexedFile[];
  replace(files: IndexedFile[]): void;
  close(): void;
}

export type CodeIndexAction = 'status' | 'enable' | 'disable' | 'rebuild' | 'delete';
