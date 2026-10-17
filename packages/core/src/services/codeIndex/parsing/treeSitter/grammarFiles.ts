import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GrammarSource } from './types.js';

/** The file name the tree-sitter engine's own WebAssembly module has. */
export const ENGINE_WASM = 'web-tree-sitter.wasm';

/** The folder of an installed package, or undefined when it is not installed. Nothing is executed. */
function packageDirectory(name: string, from: string): string | undefined {
  const require = createRequire(from);
  try { return dirname(require.resolve(`${name}/package.json`)); }
  catch { /* A package may hide its package.json behind `exports`; its entry still resolves. */ }
  try {
    let directory = dirname(require.resolve(name));
    while (directory !== dirname(directory)) {
      if (existsSync(join(directory, 'package.json')) && directory.replace(/\\/g, '/').endsWith(`node_modules/${name}`)) return directory;
      directory = dirname(directory);
    }
  } catch { /* Not installed. */ }
  return undefined;
}

/** The `grammars/` folder of this package: in the nearest parent folder (of this file or the bundle) whose package.json is named `@flexcrew/core`. */
function bundledDirectory(from: string): string | undefined {
  // `from` is a file URL (a module's own `import.meta.url`) or a plain path (a host's build config names the package.json).
  let directory = dirname(from.startsWith('file:') ? fileURLToPath(from) : from);
  while (directory !== dirname(directory)) {
    const manifest = join(directory, 'package.json');
    try { if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === '@flexcrew/core') return join(directory, 'grammars'); }
    catch { /* Not a readable manifest: keep looking up. */ }
    directory = dirname(directory);
  }
  return undefined;
}

/**
 * Where a grammar's WebAssembly file is. With `directory` (a host that ships the files in one
 * folder) only that folder is used. Otherwise the file is taken from the installed grammar
 * package, looked up from `from`. Undefined means this build does not have the grammar, and the
 * caller falls back to the structural parser.
 */
export function grammarFile(source: GrammarSource, directory?: string, from: string = import.meta.url): string | undefined {
  const folder = directory ?? (source.bundled ? bundledDirectory(from) : packageDirectory(source.package, from));
  const file = join(folder ?? '', source.file);
  return existsSync(file) ? file : undefined;
}

/** The engine's WebAssembly file in a host's folder, when the host ships one there. */
export function engineFile(directory?: string): string | undefined {
  const file = directory ? join(directory, ENGINE_WASM) : undefined;
  return file && existsSync(file) ? file : undefined;
}

/** Every file a host must ship in its grammar folder: the engine and each installed grammar. */
export function grammarFilesToShip(sources: readonly GrammarSource[], from: string): Array<{ name: string; path: string }> {
  const engine = packageDirectory('web-tree-sitter', from);
  const files = sources.flatMap(source => {
    const path = grammarFile(source, undefined, from);
    return path ? [{ name: source.file, path }] : [];
  });
  return engine && existsSync(join(engine, ENGINE_WASM)) ? [{ name: ENGINE_WASM, path: join(engine, ENGINE_WASM) }, ...files] : files;
}

/** A folder given as a URL or a path, as a path. */
export function directoryPath(directory: URL | string | undefined): string | undefined {
  return directory instanceof URL ? fileURLToPath(directory) : directory;
}
