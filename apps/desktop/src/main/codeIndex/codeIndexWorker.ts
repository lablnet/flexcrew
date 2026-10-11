import { runCodeIndexParseWorker } from '@flexcrew/core/services/codeIndex/parsing/parseWorker.js';

// Built as its own main-process entry (see electron.vite.config.ts) and named to core at startup
// with `configureCodeIndexParseWorker` in main/index.ts. The build copies the tree-sitter engine and
// grammar files into a folder beside this file (the `codeIndexGrammars` plugin in that config).
runCodeIndexParseWorker({ grammarDirectory: new URL('./code-index-grammars/', import.meta.url) });
