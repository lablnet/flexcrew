import { runCodeIndexParseWorker } from '@flexcrew/core/services/codeIndex/parsing/parseWorker.js';

// Built as its own main-process entry (see electron.vite.config.ts) and named to core at startup
// with `configureCodeIndexParseWorker` in main/index.ts.
runCodeIndexParseWorker();
