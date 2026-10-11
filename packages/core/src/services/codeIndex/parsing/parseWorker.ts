import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import type * as TypeScript from 'typescript';
import type { ParsedCode } from '../types.js';
import { parseStructuralCode } from './structural/structuralParser.js';
import { parseCode } from './typescript/tsParser.js';

/** One file to parse. The `id` is echoed back so a reply can never be matched to another request. */
export interface ParseRequest {
  id: number;
  path: string;
  source: string;
  language: string;
  parser: 'typescript' | 'structural';
}

/** The only messages a parse worker sends back. */
export type ParseResponse = { id: number; value: ParsedCode } | { id: number; error: string };

let typescript: typeof TypeScript | undefined;

/** The compiler is large, so it is loaded on the first TypeScript or JavaScript file, not at start. */
function loadTypeScript(): typeof TypeScript {
  return typescript ??= createRequire(import.meta.url)('typescript') as typeof TypeScript;
}

/** Parse one file with the parser its language is cataloged under. Source is data, never executed. */
export function parseSource(request: Pick<ParseRequest, 'path' | 'source' | 'language' | 'parser'>): ParsedCode {
  return request.parser === 'typescript'
    ? parseCode(loadTypeScript(), request.path, request.source)
    : parseStructuralCode(request.language, request.path, request.source);
}

/** Entry point of the worker thread started by `ParserWorker`: answer every request with its id. */
export function runCodeIndexParseWorker(): void {
  const port = parentPort;
  if (!port) throw new Error('The code index parse worker needs a parent port.');
  port.on('message', (request: ParseRequest) => {
    let response: ParseResponse;
    try { response = { id: request.id, value: parseSource(request) }; }
    catch (error) { response = { id: request.id, error: error instanceof Error ? error.message : String(error) }; }
    port.postMessage(response);
  });
}
