import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** How to start the parse worker. */
export interface ParseWorkerLaunch {
  /** The worker's entry file. */
  file: URL;
  /**
   * Set when `file` is TypeScript source: the module whose `register()` makes the worker able to
   * load it (`tsx/esm/api`). Built files need none.
   */
  sourceLoader?: URL;
}

let configured: URL | undefined;

/**
 * Name the built worker entry. A host that bundles core into one file (the desktop app) must call
 * this at startup, because the worker file is then no longer beside this module. Pass `undefined`
 * to go back to the default.
 */
export function configureCodeIndexParseWorker(file: URL | undefined): void {
  configured = file;
}

/**
 * Where the parse worker is: the host's entry when one was configured, else the built entry beside
 * this module, else the TypeScript source run through `tsx` (tests and scripts that run core from
 * source). Fails with a clear message instead of starting a worker that cannot load.
 */
export function parseWorkerLaunch(): ParseWorkerLaunch {
  if (configured) return { file: configured };
  const built = new URL('./parseWorkerEntry.js', import.meta.url);
  if (existsSync(fileURLToPath(built))) return { file: built };
  const source = new URL('./parseWorkerEntry.ts', import.meta.url);
  if (existsSync(fileURLToPath(source))) {
    // A worker does not inherit the loader that runs this process from source, so it gets its own.
    return { file: source, sourceLoader: pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api')) };
  }
  throw new Error('The code index parser is not available in this build.');
}
