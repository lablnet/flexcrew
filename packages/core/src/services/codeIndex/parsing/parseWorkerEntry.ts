import { runCodeIndexParseWorker } from './parseWorker.js';

// The worker file used when core runs as built files (CLI) or from source (tests, scripts). A host
// that bundles core builds its own entry and names it with `configureCodeIndexParseWorker`.
runCodeIndexParseWorker();
