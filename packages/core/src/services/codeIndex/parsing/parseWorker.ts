import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import type * as TypeScript from 'typescript';
import type { ParsedCode } from '../types.js';
import type { IndexParser } from '../catalog/languages.js';
import { parseStructuralCode } from './structural/structuralParser.js';
import { directoryPath } from './treeSitter/grammarFiles.js';
import { TreeSitterParser } from './treeSitter/treeSitterParser.js';
import { parseCode } from './typescript/tsParser.js';

/** One file to parse. The `id` is echoed back so a reply can never be matched to another request. */
export interface ParseRequest {
  id: number;
  path: string;
  source: string;
  language: string;
  parser: IndexParser;
}

/** The only messages a parse worker sends back. */
export type ParseResponse = { id: number; value: ParsedCode } | { id: number; error: string };

let typescript: typeof TypeScript | undefined;

/** The compiler is large, so it is loaded on the first TypeScript or JavaScript file, not at start. */
function loadTypeScript(): typeof TypeScript {
  return typescript ??= createRequire(import.meta.url)('typescript') as typeof TypeScript;
}

/** What a host that bundles core must tell the worker. */
export interface ParseWorkerOptions {
  /** The folder the host ships the tree-sitter engine and grammar files in. */
  grammarDirectory?: URL | string;
}

export type SourceParser = (request: Pick<ParseRequest, 'path' | 'source' | 'language' | 'parser'>) => Promise<ParsedCode>;

/**
 * Build the function that parses one file with the parser its language is cataloged under. Source
 * is data, never executed. A tree-sitter language whose grammar this build does not have is read
 * by the structural parser instead, and its symbols say so.
 */
export function createSourceParser(options: ParseWorkerOptions = {}): SourceParser {
  const treeSitter = new TreeSitterParser(directoryPath(options.grammarDirectory));
  return async request => {
    if (request.parser === 'typescript') {
      const parsed = parseCode(loadTypeScript(), request.path, request.source);
      // Every symbol says which parser read it, whichever parser that was.
      return { ...parsed, symbols: parsed.symbols.map(symbol => ({ ...symbol, language: request.language, parser: 'typescript' as const })) };
    }
    const parsed = request.parser === 'tree-sitter' ? await treeSitter.parse(request.language, request.path, request.source) : undefined;
    return parsed ?? parseStructuralCode(request.language, request.path, request.source);
  };
}

/** Entry point of the worker thread started by `ParserWorker`: answer every request with its id. */
export function runCodeIndexParseWorker(options: ParseWorkerOptions = {}): void {
  const port = parentPort;
  if (!port) throw new Error('The code index parse worker needs a parent port.');
  const parse = createSourceParser(options);
  port.on('message', (request: ParseRequest) => {
    parse(request)
      .then((value): ParseResponse => ({ id: request.id, value }))
      .catch((error: unknown): ParseResponse => ({ id: request.id, error: error instanceof Error ? error.message : String(error) }))
      .then(response => port.postMessage(response));
  });
}
