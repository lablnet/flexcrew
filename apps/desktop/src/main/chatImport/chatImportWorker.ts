import { runChatImportParseWorker } from '@flexcrew/core/services/chatImport/parseWorker.js';

// Built as its own main-process entry (see electron.vite.config.ts) and started by chatImportHandlers.
runChatImportParseWorker();
