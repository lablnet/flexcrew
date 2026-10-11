import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** How to start the parse worker: the file to run and the Node options it needs. */
export interface ParseWorkerLaunch {
  file: URL;
  execArgv: string[];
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
  if (configured) return { file: configured, execArgv: [] };
  const built = new URL('./parseWorkerEntry.js', import.meta.url);
  if (existsSync(fileURLToPath(built))) return { file: built, execArgv: [] };
  const source = new URL('./parseWorkerEntry.ts', import.meta.url);
  if (existsSync(fileURLToPath(source))) {
    // A worker does not inherit the loader that runs this process from source, so it gets its own.
    const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
    return { file: source, execArgv: ['--import', loader] };
  }
  throw new Error('The code index parser is not available in this build.');
}
