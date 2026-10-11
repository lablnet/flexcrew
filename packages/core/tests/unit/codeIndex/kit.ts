import { vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { CodeIndexService } from '../../../src/services/codeIndex/indexing/CodeIndexService.js';
import { languageForPath } from '../../../src/services/codeIndex/catalog/languages.js';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { parseCode } from '../../../src/services/codeIndex/parsing/typescript/tsParser.js';
import { MemoryStore } from './memoryStore.js';

const roots: string[] = [];
const services: CodeIndexService[] = [];
export type Parse = (path: string, source: string) => Promise<ReturnType<typeof parseCode>>;

/** Parse with the real parsers, every language the way the app does (the default parses TypeScript only). */
export function realParser(): Parse {
  const parse = createSourceParser();
  return (path, source) => { const language = languageForPath(path)!; return parse({ path, source, language: language.id, parser: language.parser }); };
}

/** A project in a temporary folder, an index over it, and counters for what the index did. */
export function kit(options: { parse?: Parse; now?: () => number } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'flexcrew-incremental-')); roots.push(root);
  const store = new MemoryStore();
  const workspace = new Workspace(root);
  const reads = new Map<string, number>();
  const readFile = workspace.readFile.bind(workspace);
  workspace.readFile = (...args: Parameters<Workspace['readFile']>) => { reads.set(args[0], (reads.get(args[0]) ?? 0) + 1); return readFile(...args); };
  const parse = vi.fn<Parse>(options.parse ?? (async (path, source) => parseCode(ts, path, source)));
  const service = new CodeIndexService({ workspace, openStore: () => store, enabled: () => true, parse, now: options.now });
  services.push(service);
  const write = (path: string, text: string, ageSeconds = 0) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
    if (ageSeconds) { const when = Date.now() / 1000 - ageSeconds; utimesSync(join(root, path), when, when); }
  };
  return { root, store, workspace, service, parse, reads, write, readsOf: (path: string) => reads.get(path) ?? 0 };
}


/** Stop every index a test started and delete its project. Call it from afterEach. */
export async function cleanupKits(): Promise<void> {
  await Promise.all(services.splice(0).map(service => service.stop()));
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}
